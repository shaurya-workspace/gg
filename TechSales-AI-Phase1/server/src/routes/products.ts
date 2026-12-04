import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { DbWrapper } from '../db/database.js';
import {
  PRODUCT_CATEGORIES,
  generateProductsWorkbook,
  parseProductsImportBuffer,
  type ProductExportRow,
} from '../services/excelService.js';
import { logAudit } from '../utils/audit.js';
import { todayDateIST } from '../utils/phone.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(150),
  brand: z.string().trim().min(1, 'Brand is required').max(60),
  model: z.string().trim().min(1, 'Model is required').max(80),
  category: z.enum(PRODUCT_CATEGORIES),
  specifications: z.string().trim().max(500).optional().default(''),
  sellingPrice: z.number().positive('Selling price must be greater than 0'),
  stockQuantity: z.number().int().min(0, 'Stock quantity cannot be negative'),
});

function computeAvailability(stockQuantity: number, isArchived = false): string {
  if (isArchived) return 'Archived';
  if (stockQuantity <= 0) return 'Out of Stock';
  if (stockQuantity <= 3) return 'Low Stock';
  return 'In Stock';
}

function nextProductCode(db: DbWrapper, companyId: string): string {
  const row = db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM products WHERE company_id = ?', [companyId]);
  return `PRD-${String((row?.cnt ?? 0) + 1).padStart(4, '0')}`;
}

export function createProductsRouter(db: DbWrapper) {
  const router = Router();

  router.get('/', (req, res) => {
    const companyId = req.user!.companyId;
    const includeArchived = req.query.includeArchived === '1';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';

    const where: string[] = ['company_id = ?'];
    const params: (string | number)[] = [companyId];

    if (!includeArchived) {
      where.push('is_archived = 0');
    }
    if (category && category !== 'All') {
      where.push('category = ?');
      params.push(category);
    }
    if (search) {
      const term = `%${search}%`;
      where.push('(name LIKE ? OR brand LIKE ? OR model LIKE ? OR specifications LIKE ? OR product_code LIKE ?)');
      params.push(term, term, term, term, term);
    }

    const products = db.all(
      `SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`,
      params
    );
    res.json({ products, categories: PRODUCT_CATEGORIES });
  });

  router.post('/', (req, res) => {
    const parsed = productSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product data' });
      return;
    }

    const companyId = req.user!.companyId;
    const d = parsed.data;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const productCode = nextProductCode(db, companyId);
    const availability = computeAvailability(d.stockQuantity);

    db.run(
      `INSERT INTO products (id, product_code, company_id, name, brand, model, category, specifications, selling_price, stock_quantity, availability, is_archived, updated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [id, productCode, companyId, d.name, d.brand, d.model, d.category, d.specifications, d.sellingPrice, d.stockQuantity, availability, now, now]
    );

    logAudit(db, {
      companyId,
      userId: req.user!.userId,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: id,
      details: { productCode, name: d.name },
    });

    res.status(201).json({ id, productCode });
  });

  router.patch('/:id', (req, res) => {
    const parsed = productSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid product update' });
      return;
    }

    const companyId = req.user!.companyId;
    const existing = db.get<{ id: string; stock_quantity: number; is_archived: number }>(
      'SELECT id, stock_quantity, is_archived FROM products WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const d = parsed.data;
    const newStock = d.stockQuantity ?? existing.stock_quantity;
    const availability = computeAvailability(newStock, existing.is_archived === 1);
    const now = new Date().toISOString();

    const updates: string[] = ['availability = ?', 'updated_at = ?'];
    const params: (string | number | null)[] = [availability, now];

    if (d.name !== undefined) {
      updates.push('name = ?');
      params.push(d.name);
    }
    if (d.brand !== undefined) {
      updates.push('brand = ?');
      params.push(d.brand);
    }
    if (d.model !== undefined) {
      updates.push('model = ?');
      params.push(d.model);
    }
    if (d.category !== undefined) {
      updates.push('category = ?');
      params.push(d.category);
    }
    if (d.specifications !== undefined) {
      updates.push('specifications = ?');
      params.push(d.specifications);
    }
    if (d.sellingPrice !== undefined) {
      updates.push('selling_price = ?');
      params.push(d.sellingPrice);
    }
    if (d.stockQuantity !== undefined) {
      updates.push('stock_quantity = ?');
      params.push(d.stockQuantity);
    }

    params.push(req.params.id, companyId);
    db.run(`UPDATE products SET ${updates.join(', ')} WHERE id = ? AND company_id = ?`, params);

    res.json({ ok: true });
  });

  router.post('/:id/archive', (req, res) => {
    const companyId = req.user!.companyId;
    const existing = db.get<{ id: string; is_archived: number; stock_quantity: number }>(
      'SELECT id, is_archived, stock_quantity FROM products WHERE id = ? AND company_id = ?',
      [req.params.id, companyId]
    );
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const nextArchived = existing.is_archived === 1 ? 0 : 1;
    const availability = computeAvailability(existing.stock_quantity, nextArchived === 1);
    db.run(
      'UPDATE products SET is_archived = ?, availability = ?, updated_at = ? WHERE id = ? AND company_id = ?',
      [nextArchived, availability, new Date().toISOString(), req.params.id, companyId]
    );

    res.json({ isArchived: nextArchived === 1 });
  });

  router.get('/export', async (req, res) => {
    const companyId = req.user!.companyId;
    const rows = db.all<ProductExportRow>(
      'SELECT product_code, name, brand, model, category, specifications, selling_price, stock_quantity, availability, updated_at FROM products WHERE company_id = ? AND is_archived = 0 ORDER BY category, name',
      [companyId]
    );
    const buffer = await generateProductsWorkbook(rows, false);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="TechSales_Products_${todayDateIST()}.xlsx"`);
    res.send(buffer);
  });

  router.get('/template', async (_req, res) => {
    const buffer = await generateProductsWorkbook([], true);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="TechSales_Product_Import_Template.xlsx"');
    res.send(buffer);
  });

  router.post('/import', upload.single('file'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please upload an Excel (.xlsx) file.' });
      return;
    }

    try {
      const { validRows, errors } = await parseProductsImportBuffer(req.file.buffer);
      const companyId = req.user!.companyId;
      const now = new Date().toISOString();

      let importedCount = 0;
      if (validRows.length > 0) {
        db.transaction(() => {
          for (const row of validRows) {
            const productCode = nextProductCode(db, companyId);
            const availability = computeAvailability(row.stockQuantity);
            db.run(
              `INSERT INTO products (id, product_code, company_id, name, brand, model, category, specifications, selling_price, stock_quantity, availability, is_archived, updated_at, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
              [
                crypto.randomUUID(),
                productCode,
                companyId,
                row.name,
                row.brand,
                row.model,
                row.category,
                row.specifications,
                row.sellingPrice,
                row.stockQuantity,
                availability,
                now,
                now,
              ]
            );
            importedCount++;
          }
          logAudit(db, {
            companyId,
            userId: req.user!.userId,
            action: 'PRODUCTS_IMPORTED',
            entityType: 'product',
            details: { importedCount, errorCount: errors.length },
          });
        });
      }

      res.json({ importedCount, errors });
    } catch {
      res.status(400).json({ error: 'Could not read Excel file. Please use the sample .xlsx template.' });
    }
  });

  return router;
}

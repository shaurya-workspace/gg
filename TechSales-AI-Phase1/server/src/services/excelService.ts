import ExcelJS from 'exceljs';

export const PRODUCT_CATEGORIES = [
  'Laptops',
  'Desktops',
  'Processors',
  'Motherboards',
  'RAM',
  'SSDs',
  'Graphics Cards',
  'Monitors',
  'Computer Accessories',
] as const;

export const ENQUIRY_STATUSES = [
  'New Enquiry',
  'Hot Lead',
  'Follow-up Pending',
  'Quotation Sent',
  'Converted',
  'Lost Lead',
] as const;

/**
 * Protects Excel exports against CSV/Spreadsheet Formula Injection (CWE-1236).
 * Any string beginning with =, +, -, @, tab, or carriage return (even after leading spaces)
 * is prefixed with a single quote so spreadsheet software treats it strictly as text.
 */
export function sanitizeExcelCell(value: unknown): string | number | null {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const str = String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

const STATUS_COLORS: Record<string, { fill: string; font: string }> = {
  'New Enquiry': { fill: 'FFE0F2FE', font: 'FF0369A1' },
  'Hot Lead': { fill: 'FFFEE2E2', font: 'FFB91C1C' },
  'Follow-up Pending': { fill: 'FFFEF3C7', font: 'FFB45309' },
  'Quotation Sent': { fill: 'FFEDE9FE', font: 'FF6D28D9' },
  Converted: { fill: 'FFD1FAE5', font: 'FF047857' },
  'Lost Lead': { fill: 'FFF1F5F9', font: 'FF475569' },
};

export interface EnquiryExportRow {
  enquiry_code: string;
  customer_name: string;
  customer_phone: string;
  customer_company_name?: string | null;
  enquiry_date: string;
  enquiry_time: string;
  product_requirement?: string | null;
  preferred_brand?: string | null;
  model?: string | null;
  configuration?: string | null;
  budget?: string | null;
  quantity?: number | null;
  conversation_summary?: string | null;
  buying_urgency?: string | null;
  salesperson_name?: string | null;
  status: string;
  next_follow_up_date?: string | null;
  last_conversation_date?: string | null;
  order_value?: number | null;
  lost_sale_reason?: string | null;
}

export async function generateEnquiriesWorkbook(rows: EnquiryExportRow[], companyName: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TechSales AI';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Customer Enquiries', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  // Title row
  sheet.mergeCells('A1:T1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = sanitizeExcelCell(`${companyName} — Customer Enquiries Report`);
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 30;

  const headers = [
    'Enquiry ID',
    'Customer Name',
    'Mobile Number',
    'Company Name',
    'Enquiry Date',
    'Enquiry Time',
    'Product Requirement',
    'Preferred Brand',
    'Model',
    'Configuration',
    'Budget',
    'Quantity',
    'Conversation Summary',
    'Buying Urgency',
    'Assigned Salesperson',
    'Enquiry Status',
    'Next Follow-up Date',
    'Last Conversation Date',
    'Order Value (INR)',
    'Lost Sale Reason',
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  for (const r of rows) {
    const row = sheet.addRow([
      sanitizeExcelCell(r.enquiry_code),
      sanitizeExcelCell(r.customer_name),
      sanitizeExcelCell(r.customer_phone),
      sanitizeExcelCell(r.customer_company_name),
      sanitizeExcelCell(r.enquiry_date),
      sanitizeExcelCell(r.enquiry_time),
      sanitizeExcelCell(r.product_requirement),
      sanitizeExcelCell(r.preferred_brand),
      sanitizeExcelCell(r.model),
      sanitizeExcelCell(r.configuration),
      sanitizeExcelCell(r.budget),
      r.quantity ?? '',
      sanitizeExcelCell(r.conversation_summary),
      sanitizeExcelCell(r.buying_urgency),
      sanitizeExcelCell(r.salesperson_name),
      sanitizeExcelCell(r.status),
      sanitizeExcelCell(r.next_follow_up_date),
      sanitizeExcelCell(r.last_conversation_date),
      r.order_value ?? '',
      sanitizeExcelCell(r.lost_sale_reason),
    ]);

    const statusStyle = STATUS_COLORS[r.status];
    if (statusStyle) {
      const statusCell = row.getCell(16);
      statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusStyle.fill } };
      statusCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: statusStyle.font } };
    }
  }

  const widths = [18, 22, 16, 20, 14, 12, 20, 16, 18, 26, 16, 10, 38, 15, 20, 18, 18, 20, 16, 24];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export interface ProductExportRow {
  product_code: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  specifications?: string | null;
  selling_price: number;
  stock_quantity: number;
  availability: string;
  updated_at: string;
}

export async function generateProductsWorkbook(rows: ProductExportRow[], isTemplate = false): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Products');

  const headers = [
    'Product ID',
    'Product Name',
    'Brand',
    'Model',
    'Category',
    'Specifications',
    'Selling Price (INR)',
    'Stock Quantity',
    'Availability',
    'Last Updated Date',
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A192F' } };
  });

  if (isTemplate) {
    sheet.addRow([
      'AUTO',
      'Dell Inspiron 15 3520',
      'Dell',
      'Inspiron 3520',
      'Laptops',
      'Intel i5 12th Gen, 16GB RAM, 512GB SSD, 15.6" FHD',
      52990,
      8,
      'In Stock',
      new Date().toISOString().slice(0, 10),
    ]);
  } else {
    for (const p of rows) {
      sheet.addRow([
        sanitizeExcelCell(p.product_code),
        sanitizeExcelCell(p.name),
        sanitizeExcelCell(p.brand),
        sanitizeExcelCell(p.model),
        sanitizeExcelCell(p.category),
        sanitizeExcelCell(p.specifications),
        p.selling_price,
        p.stock_quantity,
        sanitizeExcelCell(p.availability),
        sanitizeExcelCell(p.updated_at.slice(0, 10)),
      ]);
    }
  }

  const widths = [14, 28, 14, 18, 20, 40, 18, 15, 16, 18];
  widths.forEach((w, i) => {
    sheet.getColumn(i + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export interface ParsedProductImportRow {
  rowNumber: number;
  name: string;
  brand: string;
  model: string;
  category: (typeof PRODUCT_CATEGORIES)[number];
  specifications: string;
  sellingPrice: number;
  stockQuantity: number;
}

export async function parseProductsImportBuffer(buffer: Buffer): Promise<{
  validRows: ParsedProductImportRow[];
  errors: Array<{ rowNumber: number; message: string }>;
}> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return { validRows: [], errors: [{ rowNumber: 0, message: 'No worksheet found in Excel file.' }] };
  }

  const validRows: ParsedProductImportRow[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];

  const cellText = (val: ExcelJS.CellValue): string => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object' && 'text' in val) return String(val.text ?? '').trim();
    return String(val).trim();
  };

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // skip header
    const name = cellText(row.getCell(2).value);
    const brand = cellText(row.getCell(3).value);
    const model = cellText(row.getCell(4).value);
    const categoryRaw = cellText(row.getCell(5).value);
    const specifications = cellText(row.getCell(6).value);
    const priceRaw = Number(cellText(row.getCell(7).value).replace(/[,₹\s]/g, ''));
    const stockRaw = Number(cellText(row.getCell(8).value).replace(/[,\s]/g, '') || '0');

    // Skip completely empty rows
    if (!name && !brand && !model && !categoryRaw) return;

    const rowErrors: string[] = [];
    if (!name) rowErrors.push('Product Name is required');
    if (!brand) rowErrors.push('Brand is required');
    if (!model) rowErrors.push('Model is required');
    const matchedCat = PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === categoryRaw.toLowerCase());
    if (!matchedCat) {
      rowErrors.push(`Invalid Category "${categoryRaw}" (allowed: ${PRODUCT_CATEGORIES.join(', ')})`);
    }
    if (!Number.isFinite(priceRaw) || priceRaw <= 0) {
      rowErrors.push('Selling Price must be a positive number');
    }
    if (!Number.isInteger(stockRaw) || stockRaw < 0) {
      rowErrors.push('Stock Quantity must be a whole number >= 0');
    }

    if (rowErrors.length > 0) {
      errors.push({ rowNumber, message: rowErrors.join('; ') });
    } else if (matchedCat) {
      validRows.push({
        rowNumber,
        name,
        brand,
        model,
        category: matchedCat,
        specifications,
        sellingPrice: priceRaw,
        stockQuantity: stockRaw,
      });
    }
  });

  return { validRows, errors };
}

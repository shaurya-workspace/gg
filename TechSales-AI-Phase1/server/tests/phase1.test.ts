import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/database.js';
import { sanitizeExcelCell } from '../src/services/excelService.js';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'techsales-qa-'));
const dbFile = path.join(tempDir, 'test.sqlite');

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('TechSales AI Phase 1 — Comprehensive QA Suite', () => {
  it('covers auth, multi-company isolation, simulator, enquiries, Excel security, products, follow-ups, persistence & backup/restore', async () => {
    const config = loadConfig({ dbPath: dbFile });
    const db = await createDatabase(config.dbPath);
    const { app, getDb } = createApp(db, config);

    // 1. Unauthorized access prevention
    const unauthRes = await request(app).get('/api/dashboard');
    expect(unauthRes.status).toBe(401);

    // 2. Company A Owner registration
    const agentA = request.agent(app);
    const regA = await agentA.post('/api/auth/register-company').send({
      companyName: 'Alpha Laptops',
      city: 'Pune',
      phone: '9876500001',
      ownerName: 'Amit Owner',
      email: 'owner@alpha.com',
      password: 'StrongPassword123!',
    });
    expect(regA.status).toBe(201);
    expect(regA.body.user.role).toBe('owner');

    // 3. Company A adds a Salesperson
    const addSales = await agentA.post('/api/settings/users').send({
      name: 'Suresh Sales',
      email: 'sales@alpha.com',
      password: 'SalesPassword123!',
      role: 'salesperson',
    });
    expect(addSales.status).toBe(201);

    // 4. Salesperson login & permission enforcement
    const agentSales = request.agent(app);
    const salesLogin = await agentSales.post('/api/auth/login').send({
      email: 'sales@alpha.com',
      password: 'SalesPassword123!',
    });
    expect(salesLogin.status).toBe(200);
    expect(salesLogin.body.user.role).toBe('salesperson');

    const forbiddenAddUser = await agentSales.post('/api/settings/users').send({
      name: 'Hacker',
      email: 'hack@alpha.com',
      password: 'Password123!',
      role: 'owner',
    });
    expect(forbiddenAddUser.status).toBe(403);

    const forbiddenBackup = await agentSales.get('/api/settings/backup');
    expect(forbiddenBackup.status).toBe(403);

    // 5. Company B Owner registration & strict data isolation
    const agentB = request.agent(app);
    const regB = await agentB.post('/api/auth/register-company').send({
      companyName: 'Beta Computers',
      city: 'Delhi',
      phone: '9876500002',
      ownerName: 'Bharat Owner',
      email: 'owner@beta.com',
      password: 'StrongPassword123!',
    });
    expect(regB.status).toBe(201);

    // 6. WhatsApp Simulator + Automatic Enquiry Capture (English)
    const sim1 = await agentA.post('/api/simulator/message').send({
      customerName: 'Rohan Kulkarni',
      phone: '9876543210',
      message: 'Hi, I need 2 HP laptops i5 16GB RAM 512GB SSD under 55000 urgently',
      language: 'en',
    });
    expect(sim1.status).toBe(200);
    expect(sim1.body.enquiryCode).toMatch(/^ENQ-/);
    expect(sim1.body.extracted.preferredBrand).toBe('HP');
    expect(sim1.body.extracted.quantity).toBe(2);

    // Verify Company B cannot see Company A's enquiry
    const betaEnquiries = await agentB.get('/api/enquiries');
    expect(betaEnquiries.status).toBe(200);
    expect(betaEnquiries.body.enquiries.length).toBe(0);

    // 7. Duplicate customer prevention with normalized phone (+91 98765-43210)
    const sim2 = await agentA.post('/api/simulator/message').send({
      customerName: 'Rohan Kulkarni',
      phone: '+91 98765-43210',
      message: 'Actually make it 3 units',
      language: 'en',
      conversationId: sim1.body.conversationId,
    });
    expect(sim2.status).toBe(200);
    expect(sim2.body.enquiryId).toBe(sim1.body.enquiryId); // updated same enquiry

    // 8. Multiple distinct enquiries from same customer (Monitor)
    const sim3 = await agentA.post('/api/simulator/message').send({
      customerName: 'Rohan Kulkarni',
      phone: '09876543210',
      message: 'Also I need 4 Dell Monitors under 15000',
      language: 'en',
      conversationId: sim1.body.conversationId,
    });
    expect(sim3.status).toBe(200);
    expect(sim3.body.enquiryId).not.toBe(sim1.body.enquiryId);

    // Ambiguity check: customer with 2 open enquiries sends ambiguous quantity update
    const simAmbiguous = await agentA.post('/api/simulator/message').send({
      customerName: 'Rohan Kulkarni',
      phone: '9876543210',
      message: 'budget 60000',
      language: 'en',
      conversationId: sim1.body.conversationId,
    });
    expect(simAmbiguous.status).toBe(200);
    expect(simAmbiguous.body.flaggedForReview).toBe(true);

    // Hindi & Escalation test
    const simHindi = await agentA.post('/api/simulator/message').send({
      customerName: 'Sita Devi',
      phone: '9811122233',
      message: 'नमस्ते, मुझे लैपटॉप चाहिए',
      language: 'hi',
    });
    expect(simHindi.status).toBe(200);
    expect(simHindi.body.replyText).toContain('डेमो असिस्टेंट');

    // "koi bhi chalega" should set preferredBrand='Any' and advance to configuration question
    const simAnyBrand = await agentA.post('/api/simulator/message').send({
      customerName: 'Sita Devi',
      phone: '9811122233',
      message: 'koi bhi chalega',
      language: 'hinglish',
      conversationId: simHindi.body.conversationId,
    });
    expect(simAnyBrand.status).toBe(200);
    expect(simAnyBrand.body.extracted.preferredBrand).toBe('Any');
    expect(simAnyBrand.body.replyText).toContain('configuration');

    const simEscalate = await agentA.post('/api/simulator/message').send({
      customerName: 'Sita Devi',
      phone: '9811122233',
      message: 'I want a warranty replacement and final discount',
      language: 'en',
      conversationId: simHindi.body.conversationId,
    });
    expect(simEscalate.status).toBe(200);
    expect(simEscalate.body.extracted.escalateToSalesperson).toBe(true);

    // 9. Excel formula injection protection & Excel Export
    expect(sanitizeExcelCell('=CMD|"/C calc"!A0')).toBe("'=CMD|\"/C calc\"!A0");
    expect(sanitizeExcelCell('+1+1')).toBe("'+1+1");
    expect(sanitizeExcelCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");

    await agentA.post('/api/enquiries').send({
      customerName: '=HYPERLINK("http://evil.com")',
      phone: '9822233344',
      productRequirement: 'Desktop',
      preferredBrand: 'Dell',
    });

    const exportRes = await agentA
      .get('/api/enquiries/export?scope=all')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(exportRes.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exportRes.body);
    const sheet = wb.getWorksheet('Customer Enquiries');
    expect(sheet).toBeDefined();
    // Row 3 is the most recent enquiry (=HYPERLINK...) -> cell B3 must start with single quote
    const exportedName = String(sheet!.getRow(3).getCell(2).value);
    expect(exportedName.startsWith("'=")).toBe(true);

    // 10. Product Management & Excel Import
    const prodRes = await agentA.post('/api/products').send({
      name: 'HP Victus 16',
      brand: 'HP',
      model: '16-d0311TX',
      category: 'Laptops',
      specifications: 'i5, 16GB RAM, 512GB SSD, RTX 3050',
      sellingPrice: 68500,
      stockQuantity: 0,
    });
    expect(prodRes.status).toBe(201);

    // Add an in-stock HP laptop under 55,000 and verify Demo Assistant recommends ONLY the in-stock one
    await agentA.post('/api/products').send({
      name: 'HP Pavilion 15',
      brand: 'HP',
      model: '15-eg2009TU',
      category: 'Laptops',
      specifications: 'i5 12th Gen, 16GB RAM, 512GB SSD',
      sellingPrice: 52990,
      stockQuantity: 5,
    });

    const simCatalogMatch = await agentA.post('/api/simulator/message').send({
      customerName: 'Neha Joshi',
      phone: '9833344455',
      message: 'Hi, I need two HP laptops with i5, 16GB RAM, 512GB SSD under 55,000 urgently.',
      language: 'en',
    });
    expect(simCatalogMatch.status).toBe(200);
    expect(simCatalogMatch.body.extracted.quantity).toBe(2);
    expect(simCatalogMatch.body.replyText).toContain('HP Pavilion 15');
    expect(simCatalogMatch.body.replyText).not.toContain('HP Victus 16');

    // Regression test for 5-step button flow: Laptop -> Koi bhi chalega -> i5, 16GB RAM, 512GB SSD -> Under ₹50,000 -> 1 unit
    const f1 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: 'I need a laptop',
      language: 'en',
    });
    expect(f1.status).toBe(200);
    const convId = f1.body.conversationId;
    const enqId = f1.body.enquiryId;

    const f2 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: 'Koi bhi chalega',
      language: 'en',
      conversationId: convId,
    });
    expect(f2.body.enquiryId).toBe(enqId);
    expect(f2.body.quickReplies).toContain('i5, 16GB RAM, 512GB SSD');

    const f3 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: 'i5, 16GB RAM, 512GB SSD',
      language: 'en',
      conversationId: convId,
    });
    expect(f3.body.enquiryId).toBe(enqId);
    expect(f3.body.flaggedForReview).toBe(false);
    expect(f3.body.quickReplies).toContain('Under ₹50,000');

    const f4 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: 'Under ₹50,000',
      language: 'en',
      conversationId: convId,
    });
    expect(f4.body.enquiryId).toBe(enqId);
    expect(f4.body.flaggedForReview).toBe(false);
    expect(f4.body.quickReplies).toContain('1 unit');

    const f5 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: '1 unit',
      language: 'en',
      conversationId: convId,
    });
    expect(f5.body.enquiryId).toBe(enqId);
    expect(f5.body.replyText).toContain('HP Pavilion 15');
    expect(f5.body.autoFollowUpDate).toBeTruthy();

    // Clicking "Buy Another Product" after completion should start a fresh flow (not loop on complete)
    const f6 = await agentA.post('/api/simulator/message').send({
      customerName: 'Nidhi',
      phone: '8876596648',
      message: 'Buy Another Product',
      language: 'en',
      conversationId: convId,
    });
    expect(f6.status).toBe(200);
    expect(f6.body.quickReplies).toContain('Buy Laptop');

    // Verify simulated auto follow-up runner works
    const autoFuRes = await agentA.post('/api/followups/run-auto').send({});
    expect(autoFuRes.status).toBe(200);

    const listProds = await agentA.get('/api/products');
    const victus = listProds.body.products.find((p: { name: string }) => p.name === 'HP Victus 16');
    expect(victus.availability).toBe('Out of Stock');

    // Excel bulk import with 1 valid row and 1 invalid row
    const importWb = new ExcelJS.Workbook();
    const impSheet = importWb.addWorksheet('Products');
    impSheet.addRow(['ID', 'Name', 'Brand', 'Model', 'Category', 'Specs', 'Price', 'Stock']);
    impSheet.addRow(['AUTO', 'Dell Monitor 24', 'Dell', 'S2421HN', 'Monitors', '24 inch FHD IPS', 11500, 10]);
    impSheet.addRow(['AUTO', 'Bad Item', 'Dell', 'X1', 'InvalidCat', 'Specs', -50, 2]);
    const importBuf = Buffer.from(await importWb.xlsx.writeBuffer());

    const importRes = await agentA
      .post('/api/products/import')
      .attach('file', importBuf, 'products.xlsx');
    expect(importRes.status).toBe(200);
    expect(importRes.body.importedCount).toBe(1);
    expect(importRes.body.errors.length).toBe(1);

    // 11. Follow-up scheduling & completion
    const fuRes = await agentA.post('/api/followups').send({
      enquiryId: sim1.body.enquiryId,
      followUpDate: '2025-01-01', // past date -> overdue
      notes: 'Call customer with quote',
    });
    expect(fuRes.status).toBe(201);

    const dashRes = await agentA.get('/api/dashboard');
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.metrics.overdueFollowUpsCount).toBe(1);
    expect(dashRes.body.metrics.todaysEnquiries).toBeGreaterThanOrEqual(3);

    const completeFu = await agentA.patch(`/api/followups/${fuRes.body.id}`).send({ status: 'Completed' });
    expect(completeFu.status).toBe(200);

    // 12. Invalid input handling
    const badPhone = await agentA.post('/api/simulator/message').send({
      customerName: 'Test',
      phone: '123',
      message: 'Hello',
    });
    expect(badPhone.status).toBe(400);

    // 13. Backup & Restore
    const backupRes = await agentA
      .get('/api/settings/backup')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(backupRes.status).toBe(200);
    const backupBytes = backupRes.body as Buffer;

    // Add another product after backup, then restore and verify it's gone
    await agentA.post('/api/products').send({
      name: 'Temp Product After Backup',
      brand: 'Acer',
      model: 'A1',
      category: 'Laptops',
      sellingPrice: 30000,
      stockQuantity: 2,
    });

    const restoreRes = await agentA
      .post('/api/settings/restore')
      .attach('file', backupBytes, 'backup.sqlite');
    expect(restoreRes.status).toBe(200);

    const prodsAfterRestore = await agentA.get('/api/products');
    expect(prodsAfterRestore.body.products.some((p: { name: string }) => p.name === 'Temp Product After Backup')).toBe(
      false
    );

    // Reject invalid backup file
    const badRestore = await agentA
      .post('/api/settings/restore')
      .attach('file', Buffer.from('not a sqlite file'), 'bad.sqlite');
    expect(badRestore.status).toBe(400);

    // Verify Meta WhatsApp Settings & Webhook (Phase 2)
    const waSave = await agentA.patch('/api/settings/whatsapp').send({
      enabled: false,
      phoneNumberId: '123456789012345',
      verifyToken: 'my_verify_secret',
      accessToken: 'EAAG_SECRET_TOKEN_XYZ',
    });
    expect(waSave.status).toBe(200);

    const settingsRes = await agentA.get('/api/settings');
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.whatsappConfig.hasAccessToken).toBe(true);
    expect(settingsRes.body.whatsappConfig.maskedAccessToken).toBe('••••EN_XYZ');

    const webhookVerifyOk = await request(app).get(
      '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=my_verify_secret&hub.challenge=CHALLENGE_123'
    );
    expect(webhookVerifyOk.status).toBe(200);
    expect(webhookVerifyOk.text).toBe('CHALLENGE_123');

    const webhookVerifyBad = await request(app).get(
      '/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_123'
    );
    expect(webhookVerifyBad.status).toBe(403);

    const webhookPost = await request(app)
      .post('/api/webhooks/whatsapp')
      .send({
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: '123456789012345' },
                  contacts: [{ wa_id: '919844455566', profile: { name: 'Webhook Buyer' } }],
                  messages: [{ from: '919844455566', type: 'text', text: { body: 'I need a Dell laptop' } }],
                },
              },
            ],
          },
        ],
      });
    expect(webhookPost.status).toBe(200);

    // Verify enquiry was captured for Company A and NOT Company B
    const enqAfterWebhook = await agentA.get('/api/enquiries?search=Webhook+Buyer');
    expect(enqAfterWebhook.body.enquiries.length).toBe(1);
    const betaAfterWebhook = await agentB.get('/api/enquiries?search=Webhook+Buyer');
    expect(betaAfterWebhook.body.enquiries.length).toBe(0);

    // 14. Database persistence after restart
    getDb().close();
    const reopenedDb = await createDatabase(dbFile);
    const { app: app2, getDb: getDb2 } = createApp(reopenedDb, config);
    const agentA2 = request.agent(app2);
    const loginAfterRestart = await agentA2.post('/api/auth/login').send({
      email: 'owner@alpha.com',
      password: 'StrongPassword123!',
    });
    expect(loginAfterRestart.status).toBe(200);
    const enquiriesAfterRestart = await agentA2.get('/api/enquiries');
    expect(enquiriesAfterRestart.body.enquiries.length).toBeGreaterThanOrEqual(3);
    getDb2().close();
  }, 15000);
});

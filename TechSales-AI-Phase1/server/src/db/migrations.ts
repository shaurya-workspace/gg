import type { DbWrapper } from './database.js';

interface Migration {
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    name: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT,
        phone TEXT,
        email TEXT,
        pricing_policy_json TEXT NOT NULL DEFAULT '{}',
        settings_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner', 'salesperson')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id);

      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        phone_raw TEXT NOT NULL,
        phone_normalized TEXT NOT NULL,
        company_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(company_id, phone_normalized)
      );

      CREATE INDEX IF NOT EXISTS idx_customers_company_phone ON customers(company_id, phone_normalized);

      CREATE TABLE IF NOT EXISTS enquiries (
        id TEXT PRIMARY KEY,
        enquiry_code TEXT NOT NULL,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        enquiry_date TEXT NOT NULL,
        enquiry_time TEXT NOT NULL,
        product_requirement TEXT,
        preferred_brand TEXT,
        model TEXT,
        configuration TEXT,
        budget TEXT,
        quantity INTEGER,
        conversation_summary TEXT,
        buying_urgency TEXT CHECK(buying_urgency IN ('High', 'Medium', 'Low')),
        assigned_salesperson_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'New Enquiry' CHECK(status IN ('New Enquiry', 'Hot Lead', 'Follow-up Pending', 'Quotation Sent', 'Converted', 'Lost Lead')),
        next_follow_up_date TEXT,
        last_conversation_date TEXT,
        order_value REAL,
        lost_sale_reason TEXT,
        needs_review INTEGER NOT NULL DEFAULT 0,
        review_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(company_id, enquiry_code)
      );

      CREATE INDEX IF NOT EXISTS idx_enquiries_company_date ON enquiries(company_id, enquiry_date);
      CREATE INDEX IF NOT EXISTS idx_enquiries_company_status ON enquiries(company_id, status);
      CREATE INDEX IF NOT EXISTS idx_enquiries_customer ON enquiries(customer_id);

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        enquiry_id TEXT REFERENCES enquiries(id) ON DELETE SET NULL,
        language TEXT NOT NULL DEFAULT 'en',
        state_json TEXT NOT NULL DEFAULT '{}',
        escalated INTEGER NOT NULL DEFAULT 0,
        last_message_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_conversations_company ON conversations(company_id, last_message_at);

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender TEXT NOT NULL CHECK(sender IN ('customer', 'assistant', 'salesperson')),
        content TEXT NOT NULL,
        extracted_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        product_code TEXT NOT NULL,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        brand TEXT NOT NULL,
        model TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('Laptops', 'Desktops', 'Processors', 'Motherboards', 'RAM', 'SSDs', 'Graphics Cards', 'Monitors', 'Computer Accessories')),
        specifications TEXT,
        selling_price REAL NOT NULL,
        stock_quantity INTEGER NOT NULL DEFAULT 0,
        availability TEXT NOT NULL CHECK(availability IN ('In Stock', 'Low Stock', 'Out of Stock', 'Archived')),
        is_archived INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(company_id, product_code)
      );

      CREATE INDEX IF NOT EXISTS idx_products_company_cat ON products(company_id, category, is_archived);

      CREATE TABLE IF NOT EXISTS follow_ups (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        assigned_salesperson_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        follow_up_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Completed', 'Rescheduled')),
        notes TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_followups_company_date ON follow_ups(company_id, follow_up_date, status);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        details_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_company ON audit_logs(company_id, created_at);
    `,
  },
];

export function runMigrations(db: DbWrapper): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.all<{ name: string }>('SELECT name FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.name));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.name)) continue;
    db.transaction(() => {
      db.exec(migration.sql);
      db.run('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)', [
        migration.name,
        new Date().toISOString(),
      ]);
    });
  }
}

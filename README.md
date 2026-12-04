# TechSales AI — Phase 1

A simple, modern sales & enquiry management platform built for laptop and computer selling companies in India.

---

## 1. Quick Start for Beginners (Windows)

You do **not** need to write any code to use TechSales AI.

### First-Time Installation
1. Make sure **Node.js (LTS)** is installed on your Windows PC (download from https://nodejs.org/ if needed).
2. Double-click **`SETUP.bat`** and wait for it to finish (it installs and builds everything automatically).

### Launching & Stopping
- **Start:** Double-click **`START.bat`**. Your browser will open automatically to `http://127.0.0.1:4000`.
- **Stop:** Double-click **`STOP.bat`** when you are done for the day.

### Creating Your First Owner Account
1. When TechSales AI opens for the first time, you will see the **Register Company** screen.
2. Enter your **Shop / Company Name**, **City**, **Phone**, **Your Name**, **Email**, and a strong **Password** (minimum 8 characters).
3. Click **Create Company & Owner Account**. You will be taken straight to your dashboard and offered a quick 6-step guided tour.
4. To add salespersons later, go to **Settings → Team Members**.

---

## 2. What Is Included in Phase 1

- **Business Owner Dashboard:** Real-time database metrics (Today's Enquiries, New Customers, Hot Leads, Pending Follow-ups, Converted Customers, Action Required, Recent Conversations).
- **WhatsApp Demonstration Simulator:** Test customer enquiries in English, Hindi, or Hinglish using a rule-based demonstration assistant (clearly labeled as a demo—never invents prices or stock, and escalates unsupported requests).
- **Automatic Enquiry Capture:** Extracts product, brand, model, configuration, budget, quantity, and urgency into the database, prevents duplicate customers by normalized phone number, supports multiple enquiries per customer, and flags ambiguous updates for manual review.
- **Excel (.xlsx) Management:** One-click colour-coded Excel exports (All, Today's, Filtered) protected against spreadsheet formula injection.
- **Product Catalogue:** Manage Laptops, Desktops, Processors, Motherboards, RAM, SSDs, Graphics Cards, Monitors, and Accessories, with Excel Bulk Import, Sample Template download, and Excel Export.
- **Follow-up Tracker:** Schedule, reschedule, and complete follow-ups with conversation history and overdue alerts.
- **Multi-Company SaaS Foundation:** Strict company-level data isolation, Owner & Salesperson role permissions, audit logs, and database backup/restore.

---

## 3. Database Backup & Restore

Your data is stored locally in `data/techsales.sqlite`.
- **Backup:** Go to **Settings → Database Backup & Restore** and click **Download Backup (.sqlite)**. Save this file to a safe folder or USB drive.
- **Restore:** Click **Restore from Backup** in Settings and choose a previously saved `.sqlite` file.

---

## 4. Simple Troubleshooting Guide

| Issue | Solution |
| --- | --- |
| `START.bat` says build not found | Double-click `SETUP.bat` first and wait until it says "Setup Complete!". |
| Browser does not open automatically | Open Chrome or Edge and type `http://127.0.0.1:4000` in the address bar. |
| Port 4000 is already in use | Double-click `STOP.bat`, wait 3 seconds, and then double-click `START.bat`. |
| Forgot password | Ask your Company Owner to add a new account in **Settings → Team Members**. |
| Excel import shows row errors | Click **Sample Template** in Products, copy your items into that exact format, and re-upload. |

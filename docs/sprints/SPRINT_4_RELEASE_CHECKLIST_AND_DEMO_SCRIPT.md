# Sprint 4 Release Checklist & Demo Script

**Task ID:** S4-SM-03  
**Project:** HOPE, Inc. ERP (Group 5)  
**Sprint:** Sprint 4 (Weeks 7–8) — Module 6: Sales Transactions, Payments & Reports  
**Owner:** `@rhonacailao` (Scrum Master)  

---

## Part 1: Sprint 4 Release Checklist

Use this checklist prior to the final Sprint 4 demonstration and deployment sign-off to verify build readiness, database integrity, permissions, and end-to-end functionality.

### 1. Build & Deployment Readiness
- [ ] **Frontend & Backend Builds:** `npm run build` and `npm run lint` pass in `frontend/` with zero errors; `npm test` passes in `backend/`.
- [ ] **Vercel Deployment Status:** Production/preview deployments (`group-5-soft-eng`, `group-5-soft-eng-backend`, `hope-erp-group-5`) show **Ready** status with no runtime errors.
- [ ] **Environment & Security Hygiene:** `.env` files and secrets are excluded from Git; `backend/.env.example` reflects all required environment variables (`DATABASE_URL`, `VITE_API_URL`, etc.).

### 2. Database & Migration Verification
- [ ] **Schema & Migrations Applied:** All timestamped SQL migrations in `supabase/migrations/` (`SALES`, `SALESDETAIL`, `PAYMENT`, views, and audit log structures) run cleanly from scratch.
- [ ] **Status & Stamp Conventions:** All tables enforce `status` (`Active` / `Inactive` soft-delete) and `stamp` (`CREATED`, `EDITED`, `DELETED` with user and timestamp).
- [ ] **Row Level Security (RLS):** RLS policies are enabled and verified across all database tables.

### 3. Authentication & Role-Based Permissions
- [ ] **Server-Side Enforcement:** Protected routes enforce `requireAuth` and `requirePermission` on the backend (not UI-only hiding).
- [ ] **Role & Rights Matrix:** Menu visibility and action buttons dynamically adapt based on assigned roles and per-report/per-module permissions.
- [ ] **Audit Logging:** Create, edit, soft-delete, restore, and permission changes record entries viewable in the Superadmin Audit Log Viewer.

### 4. Core Sprint 4 Functional Checks
- [ ] **Sales Header & Line Items:** Auto-numbered sales transactions (`transNo`) save properly; adding, editing, and deleting `SALESDETAIL` items auto-fills unit prices from `PRICEHIST` as of the sales date.
- [ ] **Totals & Calculations:** Line amounts (`quantity × unit price`) and overall transaction totals compute accurately.
- [ ] **Payments & Balances:** Payments record cleanly against transactions; transaction and customer balances update accurately without overpayment errors.
- [ ] **Soft Delete & Restore:** Deleting and restoring sales records updates `status` and `stamp` while respecting delete rules for sales with details or payments.
- [ ] **Reports & Export:** All seven reports (Product Master List, Active Employees, All Employees, Employee Job History, Top Customers, Top Products, Top Sales) support date-range/Top-N filters, per-report permissions, and Print / Save as PDF.

---

## Part 2: Stakeholder Walkthrough & Demo Script

**Estimated Duration:** 10–15 Minutes  
**Target Audience:** Instructor / Stakeholders  

### Step 1: System Access & Role-Based Permissions (2 mins)
* **Presenter:** Scrum Master / Tester
* **Action:**
  1. Open the deployed Vercel application URL and log in as a **Superadmin**.
  2. Navigate to **User Management & Rights** to show active roles and per-action/per-report permissions.
  3. Open the **Audit Log Viewer** to show tracked system actions with user and timestamp stamps.
* **Expected Outcome:** Superadmin views all modules, manages rights cleanly, and sees filtered audit trail records.

### Step 2: Creating a Sales Transaction & Price-as-of-Date Lookup (3 mins)
* **Presenter:** Developer
* **Action:**
  1. Navigate to **Sales** and click **+ New Sale**.
  2. Select an active **Customer**, **Employee**, and set a specific **Sales Date**.
  3. Add two product line items (`SALESDETAIL`) with quantities.
  4. Change the **Sales Date** to an earlier effective price period and observe the unit price lookup from `PRICEHIST`.
  5. Save the transaction.
* **Expected Outcome:** Transaction auto-generates `transNo`, unit prices auto-fill accurately based on the price effective on or before the sales date, and line/header totals calculate automatically.

### Step 3: Recording Payments & Checking Balances (2 mins)
* **Presenter:** Developer / DB Admin
* **Action:**
  1. Open the newly created sales transaction and navigate to **Payments / Balances**.
  2. Record a partial payment against the transaction and view the updated balance.
  3. Record the remaining balance to settle the transaction.
* **Expected Outcome:** Transaction balance and overall customer balance reflect each payment accurately; status updates cleanly upon full payment.

### Step 4: Soft Delete, Restore & Integrity Rules (2 mins)
* **Presenter:** DB Admin / Tester
* **Action:**
  1. Attempt to delete a sale that has active details or payments to demonstrate integrity protections.
  2. Perform a soft delete on a valid test sale record and inspect the `Inactive` status badge and `DELETED` stamp.
  3. Restore the soft-deleted record.
* **Expected Outcome:** Referential rules prevent invalid deletions; soft delete sets `status = Inactive` with an updated audit stamp, and restore reactivates the record.

### Step 5: Running Reports & Print / Save as PDF (3 mins)
* **Presenter:** UI/UX Designer / Tester
* **Action:**
  1. Open the **Reports** module and run master reports (**Product Master List**, **Active Employees**, **Employee Job History**).
  2. Run analytical reports (**Top Customers**, **Top Products**, **Top Sales**) with a date range and Top $N$ filter.
  3. Click **Print / Save as PDF** on a report.
  4. *(Optional)* Log in as a restricted user to confirm unauthorized reports are hidden/blocked.
* **Expected Outcome:** All seven reports render clean, accurate data with proper print/PDF formatting, and per-report access rights are strictly enforced.

### Step 6: Wrap-Up & Q&A (1–2 mins)
* **Presenter:** Scrum Master
* **Action:** Summarize end-to-end completion across all 6 ERP modules (Sprints 1–4) and open the floor for instructor feedback and questions.
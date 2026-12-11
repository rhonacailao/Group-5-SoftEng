# Sprint 4 Planning Notes
**Sprint:** Sprint 4 (Weeks 7 - 8)
**Module:** Module 6 (Sales Transactions, Payments & Reports)

## 1. Sprint Goals
- Implement sales transaction workflows, including transaction creation (customer, salesperson, date), adding line items (product, quantity), and auto-filling unit prices from price history as of the sales date.
- Build customer payment recording against sales transactions and maintain accurate running balance views per transaction and per customer.
- Deliver comprehensive reporting (including sales summary reports and PDF exports), audit-viewer support, database report queries/views, and full end-to-end and cross-module regression testing.

## 2. Role Priorities & Focus Areas
| **Role** | **Priorities for Sprint 4** |
| --- | ----- |
| Scrum Master | Configure Sprint 4 planning notes and project board with user stories and acceptance criteria, and address any carryover items or risks from Sprint 3. Conduct mid-sprint checks, maintain the impediment log, track final sprint velocity/burndown metrics, and facilitate the Sprint 4 review, retrospective, and final project closeout. |
| Backend Developer | Build sales transaction creation endpoints (customer, salesperson, date), line item management (product, quantity), and automatic unit price lookup from price history as of the sales date. Implement payment recording against transactions, running balance views per transaction and customer, sales summary reports, and PDF export functionality with role-based permissions. |
| DB Admin | Write optimized database views and report queries for sales summaries, customer balances, and transaction histories. Verify database indexes, audit logging, and foreign-key constraints across sales and payment tables, and ensure final schema migrations and demo/seed data are clean and reproducible. |
| UI/UX Designer | Design wireframes and high-fidelity mockups for sales transaction entry, payment recording, balance views, and report/audit-viewer screens. Provide developer handoff notes covering required UI states (validation, empty, error, and confirmation states) and conduct a final usability review across Sprint 4 screens. |
| Tester | Write and execute test cases for sales transactions, price-as-of-date auto-fill logic, and payment and running balance calculations. Execute full end-to-end workflows (register, approve, login, sell, pay) and cross-module regression tests across Sprints 1–4, log bug reports, and verify fixes before release. |[cite: 1, 2, 5, 6]
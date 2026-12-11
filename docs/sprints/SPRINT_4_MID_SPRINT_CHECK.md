# [S4-SM-02] Sprint 4 Mid-Sprint Check Notes: Week 7

**Project:** HOPE, Inc. ERP  
**Sprint:** 4 (Final Sprint)  
**Coverage:** Week 7 (Days 1–5)  
**Modules:** Sales Orders & Invoicing, Payments, Final Integration, and Release Readiness  

---

## 1. Snapshot

| Metric | Value |
|---|---|
| Merged PRs | 1 of 30 (3.3%) *(S4-SM-01 planning notes merged; 0 feature/DB/UI/QA PRs merged)* |
| Sprint time elapsed | 5 of 10 days (50%) |
| Week 7 tasks merged | 1 of 15 due (6.7%) |
| Open impediments | 2 (2 High) |
| Overall status | **At risk (Zero mid-sprint PR velocity & Vercel deployment blockers)** |

---

## 2. Week 7 Task Status

| Task ID | Task | Role | Due | Status | Notes |
|---|---|---|---|---|---|
| S4-SM-01 | Sprint 4 planning notes, final board, and Sprint 3 carryover triage | Scrum Master | 1 | Merged | Completed on schedule |
| S4-DEV-01 | Sales order list and create/edit header + line items (calculated subtotals and totals) | Developer | 2 | In progress | GitHub issue created; no PR submitted yet |
| S4-DBA-01 | DB migration/constraints: `sales_order`, `sales_order_item`, `payment` integrity & status checks | DB Admin | 2 | In progress | GitHub issue created; no PR submitted yet |
| S4-UIX-01 | Wireframes: sales order, invoice, and payment screens | UI/UX Designer | 2 | In progress | GitHub issue created; no PR submitted yet |
| S4-DEV-02 | Order status transitions (Draft → Confirmed → Cancelled) and line-item locking | Developer | 3 | In progress | GitHub issue created; no PR submitted yet |
| S4-TST-01 | Test cases: sales orders, line-item math, and status locking | Tester | 3 | In progress | GitHub issue created; no PR submitted yet |
| S4-UIX-02 | Hi-fi mockups and handoff notes for Sales, Invoicing & Payments | UI/UX Designer | 3 | In progress | GitHub issue created; no PR submitted yet |
| S4-DEV-03 | Generate invoice from confirmed sales order & invoice print/detail view | Developer | 4 | In progress | GitHub issue created; no PR submitted yet |
| S4-DBA-02 | Views/queries: order totals, invoice balances, and payment reconciliation | DB Admin | 4 | In progress | GitHub issue created; no PR submitted yet |
| S4-DEV-04 | Record customer payments (partial/full) and auto-update invoice payment status | Developer | 5 | In progress | GitHub issue created; no PR submitted yet |
| S4-DBA-03 | Final end-to-end seed/demo data across all 6 ERP modules | DB Admin | 5 | In progress | GitHub issue created; no PR submitted yet |
| S4-TST-02 | Test cases: invoicing, partial/full payments, and balance calculations | Tester | 5 | In progress | GitHub issue created; no PR submitted yet |
| S4-UIX-03 | Final cross-module UI consistency and usability audit | UI/UX Designer | 5 | In progress | GitHub issue created; no PR submitted yet |
| S4-SM-02 | Mid-sprint check and impediment log | Scrum Master | 5 | In progress | This document |

---

## 3. Check Notes

**Went well**
- **Complete backlog initialization:** All Sprint 4 task issues across every role (Scrum Master, Developer, DB Admin, UI/UX Designer, and Tester) were populated and assigned on GitHub, giving the team clear acceptance criteria and tracking visibility.

**Needs attention**
- **Zero code/artifact PRs merged in Week 7:** Outside of `S4-SM-01`, **zero PRs** were opened or merged during Days 1–5 because team members were occupied with back-to-back external academic projects. While GitHub issues were created, actual execution and PR submissions are starting late.
- **Vercel deployment instability:** The team is struggling to deploy recent updates cleanly to Vercel, creating friction when verifying live builds and preview environments.
- **Compressed Week 8 execution window:** With all Week 7 deliverables (`S4-DEV-01` to `04`, `S4-DBA
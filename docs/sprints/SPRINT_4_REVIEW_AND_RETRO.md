# Sprint 4 Review, Retrospective & Final Project Report

**Project:** HOPE, Inc. ERP System  
**Task ID:** S4-SM-05  
**Facilitator / Author:** @rhonacailao (Scrum Master)  
**Sprint:** Sprint 4 of 4 (Weeks 7–8 — Final Delivery)  
**Date:** December 11, 2026  

---

## Part 1: Sprint 4 Review & Final System Demo

### 1.1 Sprint 4 Goal Evaluation
* **Sprint 4 Focus:** Module 6 (Sales Transactions, Payments & Balances, Seven Printable Reports, Superadmin Audit Log Viewer) & Full System Readiness.
* **Overall Status:** Completed & Verified

### 1.2 Completed Sprint 4 Deliverables
| Task ID | Deliverable / Feature | Role | Verification & Demo Outcome |
| :--- | :--- | :--- | :--- |
| **S4-DEV-01 – 08** | Sales header & line items (auto-fill unit price from `PRICEHIST`), payment recording, customer/transaction balances, soft delete/restore, 7 reports (with Print/Save as PDF), and Superadmin Audit Log Viewer | Developer | Verified end-to-end; all calculations, filters, and role-based report rights work as specified. |
| **S4-DBA-01 – 06** | Sales total & line amount queries, payment balance view, 7 report SQL queries, filtered audit log query, delete protection rules, and final DB rebuild/backup verification | DB Admin | Verified clean schema rebuild from `supabase/migrations/`, RLS enforcement, and referential integrity. |
| **S4-TST-01 – 06** | Sales & price-as-of-date test cases, payment/balance tests, all 7 report tests, full end-to-end workflow test, full regression suite, and final test sign-off report | Tester | All automated (`PGlite`) and manual E2E/regression test suites passed without critical defects. |
| **S4-UIX-01 – 05** | Wireframes for sales entry, payment/balance screens, 7 reports & audit viewer, hi-fi mockups/handoff notes, and final UI consistency/usability pass | UI/UX Designer | Verified consistent Tailwind styling, status badges, audit stamps, and responsive layouts across all 6 modules. |
| **S4-SM-01 – 05** | Sprint 4 planning notes/board, mid-sprint check & impediment log, release checklist & demo script, final peer evaluations, and final review/retro/project report | Scrum Master | All Scrum ceremonies, documentation, PR tracking, and peer evaluations finalized. |

---

## Part 2: Sprint 4 & Overall Project Retrospective

### 2.1 What Went Well (Keep Doing)
* **Complete End-to-End Delivery:** Delivered all 6 modules of the HOPE, Inc. ERP system across the 4 sequential 2-week sprints (120 planned tasks across Sprints 1–4) in alignment with the Student Guide.
* **Strong Architectural Consistency:** Establishing standardized CRUD patterns, soft deletes (`status` + `stamp`), server-side authorization (`requireAuth` / `requirePermission`), and Row Level Security (RLS) early in Sprint 1 accelerated feature development in Sprints 2–4.
* **Automated Testing & Migration Discipline:** Using timestamped migrations in `supabase/migrations/` and Node's test runner with in-memory `PGlite` kept database changes reproducible and regression checks fast.

### 2.2 What Could Be Improved (Challenges Faced)
* **Mid-Sprint Bottlenecks & External Workload:** Concurrent academic projects caused delayed PR starts during the first half of Sprint 4, compressing development, review, and QA timelines into Days 6–10.
* **Deployment & Preview Verification:** Coordinating environment variables and preview builds across Vercel (`frontend` and `backend`) required extra troubleshooting mid-sprint before stabilizing for the final release.

### 2.3 Key Process Learnings & Takeaways
1. **Start Integration Early:** Opening draft PRs early and verifying frontend-to-backend integration against live preview environments prevents last-minute merge queues.
2. **Enforce Traceability & Definition of Done:** Linking every PR to a Sprint Task Plan ID and GitHub issue (`Closes #n`) with mandatory peer approval maintained high code quality even under tight deadlines.
3. **Proactive Blocker Escalation:** Logging impediments early allowed the team to reprioritize critical-path tasks (DB views/queries -> Backend APIs -> Frontend UI -> QA sign-off) and finish on schedule.

---

## Part 3: HOPE, Inc. ERP — Final Project Report

### 3.1 Executive Summary
The **HOPE, Inc. ERP System** is a full-stack, database-driven Enterprise Resource Planning web application built over an 8-week schedule (four 2-week sprints) by **Group 5**. The system centralizes core business operations—Authentication & User Management, Customers, Products & Price History, Human Resources, Sales & Payments, and Reporting—under strict role-based access control and auditability.

### 3.2 Team Roster & Roles
| Role | Team Member | GitHub Handle | Core Responsibilities |
| :--- | :--- | :--- | :--- |
| **Scrum Master** | Cailao, Rhona Angelica | `@rhonacailao` | Sprint planning, board management, velocity/burndown tracking, impediment logs, reviews/retros, release coordination |
| **UI/UX Designer** | Bautista, Beatriz Marie | `@bearbau` | Design system, wireframes, hi-fi mockups, developer handoff notes, final UI consistency & usability pass |
| **Developer** | Emnacin, Reb | `@RebEmnacin` | Frontend (React 19, TypeScript, Tailwind CSS 4) & Backend (Node.js, Express 5) implementation across all 6 modules |
| **DB Admin** | Ibuig, Karla Mae | `@karlamaemori` | PostgreSQL/Supabase schema migrations, views, complex SQL queries, RLS policies, seed data, DB backup/rebuild |
| **Tester** | Balajadia, Ian Carlo | `@IanCarloArimas` | Sprint test plans, automated `PGlite` tests, edge-case & permission verification, E2E & full regression sign-off |

### 3.3 Sprint Milestones & Module Summary
| Sprint | Timeline | Modules Delivered | Key Outcomes & Milestones |
| :--- | :--- | :--- | :--- |
| **Sprint 1** | Weeks 1–2 | **Module 1:** Authentication & User Management | Repo setup, CI/PR/issue templates, DB schema & seed data, register/login/password reset, user approval/blocking, 36-right catalogue & role permissions, initial Vercel deployment. |
| **Sprint 2** | Weeks 3–4 | **Module 2:** Customer Management<br>**Module 3:** Product Management & Price History | Customer CRUD with search & soft delete/restore; Product catalog CRUD; effective-date `PRICEHIST` tracking and current-price lookup. |
| **Sprint 3** | Weeks 5–6 | **Module 4:** Department & Job Management<br>**Module 5:** Employee Management & Job History | Department & Job CRUD; Employee master records & separation tracking; chronological `JOBHISTORY` assignments and salary progression. |
| **Sprint 4** | Weeks 7–8 | **Module 6:** Sales Transactions, Payments & Reports | Auto-numbered Sales headers & detail lines with historical price lookup; partial/full payment recording & balance tracking; 7 printable/PDF reports with per-report user rights; Superadmin Audit Log viewer; full E2E & regression sign-off. |

### 3.4 Technical Architecture & Quality Highlights
* **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, React Router, Zustand (hosted on Vercel).
* **Backend:** Node.js, Express 5, `pg`, `bcryptjs`, `helmet`, `express-rate-limit`, `nodemailer`.
* **Database:** PostgreSQL on Supabase with timestamped SQL migrations, soft-delete `status`/`stamp` auditing across all tables, and Row Level Security (RLS).
* **Security & QA:** Server-side `requireAuth` and `requirePermission` middleware on all protected routes, rate-limited auth endpoints, zero committed secrets, and automated unit/integration test suites.

---

## Acceptance Criteria Checklist (`S4-SM-05`)
- [ ] **Final Review & Demo Completed:** Reviewed completed Sprint 4 and overall project deliverables against goals with the team.
- [ ] **Retrospective Documented:** Captured team feedback, key takeaways, and process learnings from Sprint 4 and the project overall.
- [ ] **Final Project Report Compiled:** Created and finalized the project report summarizing deliverables, milestones, and overall outcomes.
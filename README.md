# HOPE, Inc. ERP

**Group 5 – Software Engineering**

![Node](https://img.shields.io/badge/Node-%E2%89%A520-339933?logo=nodedotjs&logoColor=white) ![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white) ![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)


A database-driven Enterprise Resource Planning (ERP) system for Hope, Inc. It replaces separate departmental spreadsheets with one shared database covering customers, products, employees and sales, protected by role-based access control and a full audit trail.

---

## Table of Contents

1. [About the Project](#1-about-the-project)
2. [Features](#2-features)
3. [Tech Stack](#3-tech-stack)
4. [Project Structure](#4-project-structure)
5. [Getting Started](#5-getting-started)
6. [Environment Variables](#6-environment-variables)
7. [Database](#7-database)
8. [Testing](#8-testing)
9. [Deployment](#9-deployment)
10. [Team and Roles](#10-team-and-roles)
11. [Team Workflow](#11-team-workflow)
12. [Documentation Index](#12-documentation-index)

---

## 1. About the Project

Every screen in the app is a view of rows from a single PostgreSQL database. What a person sees and can do depends on their **role** and the **rights** granted to them, and the server verifies this on every request.

### Modules

| Module | What it manages | Main tables |
|---|---|---|
| Customers | Who we sell to (name, address, payment terms) | `customer` |
| Products | Catalogue and effective-date price history | `product`, `pricehist` |
| Human Resources | Employees, jobs, departments, job/salary history | `employee`, `job`, `department`, `jobhistory` |
| Sales | Sale header and detail lines, payments, balances | `sales`, `salesdetail`, `payment` |
| Reports | 7 read-only reports with Print / Save as PDF | reads all of the above |
| User Management | Accounts, approval, blocking, per-action rights | `app_user`, `role`, `module`, `rights`, `user_permission`, `password_reset_token` |
| Audit Log | Viewer for create / edit / delete / restore / rights changes | audit tables |

### User roles

| Role | Can do |
|---|---|
| **Superadmin** | Everything, including approving users, designating admins and assigning any role |
| **Admin** | Manages users and their rights; cannot see or change Superadmin accounts |
| **User** | Only the modules and actions an Admin has granted (per-action rights) |

New registrations always start as a **User** with status **Pending** until approved.

### Key design rules

- **Soft delete.** Deleting sets `status = 'Inactive'`; rows can be restored. Users see only Active rows, Admins see all.
- **Stamp.** Every row records the latest action (created / edited / deleted), who did it and when.
- **Derived data is not stored.** Sale totals, balances and current prices are calculated from `salesdetail`, `payment` and `pricehist`.
- **Security on the server.** Hiding a button is not enough. The API checks authentication and rights on every request, and Row Level Security (RLS) is enabled on database tables.

---

## 2. Features

- **Authentication:** registration (pending approval), login, forgot / reset password, and one-time "set your password" links sent after approval.
- **Rights matrix:** per-module, per-action permissions, plus a separate right for each report.
- **Customers and Products:** search, create, edit, soft delete / restore, and product price history with effective dates and a current-price display.
- **Human Resources:** departments, jobs, employees and job history (promotions, transfers, salary changes) with one effective date per employee.
- **Sales:** auto-numbered transactions, line items that auto-fill the unit price as of the sale date, computed totals, payments and running balances (customer and transaction).
- **Reports:** Product Master List, Active Employees, All Employees, Employee Job History, Top Customers, Top Products, Top Sales (date-range and Top-N filters).
- **Audit log viewer** with filters.
- **Demo mode:** the frontend ships with demo data so the UI can be explored without a live API (see `VITE_DEMO_LOGIN`).

---

## 3. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router 7, Zustand |
| Backend | Node.js (>= 20), Express 5, `pg`, bcryptjs, helmet, cors, express-rate-limit, nodemailer |
| Database | PostgreSQL on Supabase (SQL migrations in `supabase/migrations`) |
| Tests | Node's built-in test runner with in-memory Postgres ([PGlite](https://pglite.dev)) |
| Hosting | Vercel (frontend and backend as separate projects) |

---

## 4. Project Structure

```
Group-5-SoftEng/
├── backend/               Express API
│   ├── api/index.js         Vercel serverless entry point
│   ├── src/
│   │   ├── app.js           App setup and route mounting
│   │   ├── server.js        Local server (npm run dev / start)
│   │   ├── routes/          URL -> controller wiring
│   │   ├── controllers/     Request/response handling
│   │   ├── services/        Business rules
│   │   ├── repositories/    SQL access
│   │   ├── middleware/      auth, permission, rateLimit, errorHandler
│   │   ├── config/          db, mailer, business settings
│   │   └── utils/           validators, password, tokens
│   ├── scripts/             create-superadmin.js, check-db.js
│   └── test/                *.test.js and helpers/setup.js
├── frontend/              React + Vite app
│   └── src/
│       ├── pages/           One page per module
│       ├── components/      Dialogs, tables, forms, report sheet
│       ├── lib/             API clients, demo data, report config
│       └── store/           Auth state (Zustand)
├── supabase/
│   ├── migrations/          SQL migrations (run in timestamp order)
│   ├── seed.sql             Demo data
│   └── config.toml
├── scripts/               migrate.cmd, database-backup.mjs, rollback SQL
├── docs/                  Roadmap, team agreement, DoD, DB guide, sprint notes
├── SprintTest/            Test records per sprint task
├── CodeSCR/               Screenshot evidence for test cases
└── .github/               PR/issue templates, workflows, agent instructions
```

---

## 5. Getting Started

**Prerequisites:** Git, Node.js 20+ and npm, and a PostgreSQL database (the team uses a Supabase project).

### 1. Clone

```bash
git clone <repo-url>
cd Group-5-SoftEng
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env      # then fill in DATABASE_URL (never commit .env)
npm run dev               # http://localhost:3000
```

Check that it is up: `GET http://localhost:3000/api/health`.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev               # http://localhost:5173
```

Other frontend scripts: `npm run build`, `npm run lint`, `npm run preview`.

### 4. Create the first Superadmin

```bash
cd backend
npm run create-superadmin -- someone@example.com "First" "Last"
```

No password is typed or stored in the repo. The script creates the account and sends a one-time "set your password" link. If `SMTP_HOST` is empty, the email is printed in the terminal instead.

### Backend scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API with auto-reload |
| `npm start` | Start the API |
| `npm test` | Run the backend test suite |
| `npm run create-superadmin -- <email> "<First>" "<Last>"` | Create or re-invite a Superadmin |

---

## 6. Environment Variables

Copy `backend/.env.example` to `backend/.env`.

| Variable | Purpose | Default / example |
|---|---|---|
| `PORT` | API port | `3000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://user:password@host:5432/dbname` |
| `FRONTEND_URL` | Allowed CORS origin and base for links in emails | `http://localhost:5173` |
| `SESSION_HOURS` | Login session length | `8` |
| `BCRYPT_ROUNDS` | Password hashing strength | `12` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Email server. Leave `SMTP_HOST` empty in development to print emails in the terminal | port `587` |
| `MAIL_FROM` | Sender shown on emails | `"HOPE ERP <no-reply@example.com>"` |
| `VITE_API_URL` | Backend URL used by the frontend | `http://localhost:3000` |
| `VITE_DEMO_LOGIN` | Set to `off` to disable demo login on the frontend | `on` |

> Never commit `.env`, passwords or access tokens.

---

## 7. Database

Migrations live in `supabase/migrations/` and run in timestamp order. They cover the schema, audit log, user management and rights, HR, sales, payments, report queries, indexes and delete guards.

### Migrations (Windows)

```bat
npx.cmd supabase login
npx.cmd supabase link
scripts\migrate.cmd preview    :: dry run, review pending migrations
scripts\migrate.cmd apply      :: only after Scrum Master / team approval
```

Create a new migration with `npx.cmd supabase migration new <name>`. Do not apply unreviewed migrations to the shared database.

### Local demo data

`supabase/seed.sql` adds demo customers, products (`DM9001`–`DM9003`) with price history, departments, jobs, employees and job history. It runs after migrations with `npx.cmd supabase db reset` against a local Supabase database, and is safe to re-run (`ON CONFLICT DO NOTHING`).

### Backup and restore

```bash
node scripts/database-backup.mjs backup [archive.dump]
node scripts/database-backup.mjs restore <archive.dump>
```

Requires `DATABASE_URL` in the environment. Backups cover the `public` schema; restore asks for interactive confirmation. A rollback script is available at `scripts/rollback/hopeDB_down.sql`.

See [`docs/database/database-setup.md`](docs/database/database-setup.md) for the full guide.

---

## 8. Testing

### Automated backend tests

```bash
cd backend
npm test
```

Tests use Node's built-in runner and an in-memory Postgres (PGlite), so they need no internet, no Docker and never touch Supabase. They cover authentication, the rights matrix, customers, products and price history, HR and job history, sales, payments, balances, reports and the audit log.

### Frontend checks

```bash
cd frontend
npm run lint
npm run build
```

### Sprint test records

Each sprint task has a manual test record in `SprintTest/SprintN/<TASK-ID>` with steps, expected and actual results, and a PASS/FAIL status, backed by screenshots in `CodeSCR/`.

```
Test Case ID:     TC-DEV-02
Test Component:   Backend App Skeleton & Server Startup
Test Steps:       1. cd backend  2. npm install  3. npm run dev
Expected Result:  Packages install cleanly; API listens on port 3000
Actual Result:    (what really happened)
Status:           PASS / FAIL
Evidence:         CodeSCR/TC-DEV-02.png
```

### Bug reporting

Open a GitHub Issue with the **Bug Report** template. A bug is closed only after the fix is verified by someone other than the author and a regression test is added.

---

## 9. Deployment

The frontend and backend are deployed as two separate Vercel projects.

- **Backend:** `backend/api/index.js` exports the Express app as a single serverless function, and `backend/vercel.json` routes all paths to it.
- **Frontend:** `frontend/vercel.json` proxies `/api/*` to the deployed backend and serves `index.html` for all other routes (single-page app).

Set the environment variables from [section 6](#6-environment-variables) in each Vercel project. Before a release, follow [`docs/sprints/SPRINT_4_RELEASE_CHECKLIST_AND_DEMO_SCRIPT.md`](docs/sprints/SPRINT_4_RELEASE_CHECKLIST_AND_DEMO_SCRIPT.md).

---

## 10. Team and Roles

| Role | Member | GitHub | Responsibilities |
|---|---|---|---|
| **Scrum Master** | Rhona Angelica Cailao | `@rhonacailao` | Sprint planning and board, repo governance, working agreement, reviews/retros, approves DB migrations |
| **UI/UX Designer** | Beatriz Marie Bautista | `@bearbau` | Design system, wireframes, mockups, handoff notes, usability reviews |
| **Developer (Backend)** | Reb Emnacin | `@RebEmnacin` | App scaffold, auth, User Management, module screens and APIs |
| **DB Admin / DevSecOps** | Karla Mae Ibuig | `@karlamaemori` | Schema, migrations, seed data, RLS, audit log, queries and indexes |
| **Tester** | Ian Carlo Balajadia | `@IanCarloArimas` | Test plans and cases, permission and regression tests, bug reports, sign-off |

### Sprint plan

| Sprint | Weeks | Focus |
|---|---|---|
| 1 | 1–2 | Scaffold, register / login / reset, User Management, rights, main page |
| 2 | 3–4 | Customers and Products (with price history) |
| 3 | 5–6 | Human Resources (employees, jobs, departments, job history) |
| 4 | 7–8 | Sales, payments, Reports, audit log viewer, final tests and release |

---

## 11. Team Workflow

1. Pick a task from the sprint plan and open an issue using the **Sprint Task** template.
2. Create a feature branch. **Never commit directly to `main`.**
3. Open a PR using the template; link the issue and Task ID.
4. Get approval from at least one teammate and resolve all comments.
5. Merge. Only valid PRs count: merged, linked to an issue, approved by a teammate and non-trivial.

**Definition of Done:** self-reviewed and tested locally · acceptance criteria met · follows coding guidelines · peer-approved · all threads resolved.

### Security reminders

- Never commit `.env`, passwords or access tokens.
- Store only password hashes, never passwords.
- Enable RLS on every new table.
- Enforce rights on the server, not just in the UI.

---

## 12. Documentation Index

| Document | Location |
|---|---|
| Roadmap and sprint plan | [`docs/ROADMAP.md`](docs/ROADMAP.md) |
| Team agreement | [`docs/TEAM_AGREEMENT.md`](docs/TEAM_AGREEMENT.md) |
| Definition of Done | [`docs/DEFINITION_OF_DONE.md`](docs/DEFINITION_OF_DONE.md) |
| Database setup guide | [`docs/database/database-setup.md`](docs/database/database-setup.md) |
| Sprint planning, reviews and retros | [`docs/sprints/`](docs/sprints/) |
| Sprint test records | [`SprintTest/`](SprintTest/) |

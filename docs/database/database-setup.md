
#  Database Setup Guide

## 1. Overview

The HOPE ERP project uses Supabase as its database platform. Supabase provides a PostgreSQL database for storing and managing application data.

## 2. Prerequisites

Before starting, make sure you have:

- Git
- Visual Studio Code
- Node.js and npm
- A Supabase account
- Access to the team's Supabase project

## 3. Initial Setup

1. Clone the team's GitHub repository.
2. Open the repository in VS Code.
3. Open the VS Code terminal.
4. Log in to Supabase:

   npm.cmd exec -- supabase login

5. Link the repository to the team's Supabase project:

   npm.cmd exec -- supabase link

6. Select the correct project and complete authentication.

## 4. Database Migrations

Database migrations are SQL files used to manage changes to the database structure.

Migration files are stored in:

supabase/migrations/

Job history records enforce one effective date per employee. The database rejects
inserts or updates that would create a duplicate employee/effective-date pair.

Application users can optionally link to one employee through `app_user.empno`.
The database rejects nonexistent employee IDs and prevents an employee from being
linked to multiple accounts. Unlinked accounts are allowed.

Create a new migration using:

npm.cmd exec -- supabase migration new migration_name

Before applying migrations, review the SQL files and coordinate with the Scrum Master.

Preview pending migrations using:

npm.cmd exec -- supabase db push --linked --dry-run

After approval, apply migrations using:

npm.cmd exec -- supabase db push --linked

Do not apply unreviewed migrations to the shared database.

## 5. Local Demo Data

The configured `supabase/seed.sql` adds three demo customers, three products,
and two effective-date prices per product. It also adds three demo departments,
three jobs, four employees, and five related job history entries. It runs after
migrations with `npm.cmd exec -- supabase db reset` against the local Supabase database.
The inserts use `ON CONFLICT DO NOTHING`, so re-running the seed does not
duplicate records or overwrite existing rows.

The demo product codes are `DM9001` through `DM9003`; their price histories use effective dates `2025-01-01` and `2025-06-01`.

For a clean local rebuild, reset the database from the migration files and seed:

```sh
npm.cmd exec -- supabase db reset
```

The reset must complete without migration errors. Confirm the migration history
with:

```sh
npm.cmd exec -- supabase migration list
```

## 6. Database Verification

1. Open the Supabase Dashboard.
2. Select the HOPE ERP project.
3. Open SQL Editor.
4. Run the following query:

SELECT 1 AS connection_test;

5. A result of 1 confirms that the SQL Editor can execute a query.

## 7. Security Guidelines

- Never commit database passwords or access tokens.
- Do not upload .env files containing secrets.
- Use individual Supabase accounts for team access.
- Enable Row Level Security for application tables.
- Review database changes before merging Pull Requests.

## 8. Local CLI Verification

Docker Desktop must be running before using the local Supabase stack. The local
database is available at `127.0.0.1:54322`, and the Studio UI is normally
available at `http://127.0.0.1:54323`.

After starting the stack, verify it with:

```sh
npm.cmd exec -- supabase status
npm.cmd exec -- supabase migration list
```

The migration list should include every timestamped migration in
`supabase/migrations/`. If the local database is unavailable, start Docker
Desktop and run `npm.cmd exec -- supabase start` before retrying.

## 9. HR Delete Validation

Database delete guards prevent deletion of an employee, department, or job while
dependent job history or sales records remain. These guards raise a foreign-key
error with a clear message and a hint for removing or reassigning the child
records first.

## 10. Query Indexes

The `20261130173000_lookup_indexes.sql` migration adds indexes for
sales customer/employee/date filters, job history job/department lookups,
sales-detail product lookups, payment-to-sales lookups, and product price
history retrieval. Existing primary-key, HR employee-history, user-management,
and customer/product search indexes are reused rather than duplicated.

After applying the migration, verify the expected indexes in Supabase SQL
Editor:

```sql
SELECT indexname, tablename
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'sales_custno_idx',
    'sales_empno_idx',
    'sales_salesdate_idx',
    'jobhistory_jobcode_idx',
    'jobhistory_deptcode_idx',
    'salesdetail_prodcode_idx',
    'payment_transno_idx',
    'pricehist_prodcode_effdate_desc_idx'
  )
ORDER BY indexname;
```

The query should return eight rows.

## 11. Final Sprint 4 Database Surface

The final Sprint 4 migration set includes the following database views and
functions:

- Sales totals: `sales_line_amounts`, `sales_totals`, and
  `overall_sales_total`.
- Payment balances: `sales_payment_balances` and
  `customer_payment_balances`.
- Reports: `report_product_master_list`, `report_active_employees`,
  `report_all_employees`, `report_employee_job_history`,
  `report_top_customers`, `report_top_products`, and `report_top_sales`.
- Audit inspection: `report_audit_log`.

The `20261211103500_sales_delete_rules.sql` migration adds the sales soft-delete
column, the historical-child delete guard, and the active-sales date index.

A clean rebuild should apply every migration in timestamp order and seed the
demo data. After a rebuild, verify the Sprint 4 surfaces with:

```sql
SELECT * FROM public.overall_sales_total;
SELECT * FROM public.customer_payment_balances LIMIT 10;
SELECT * FROM public.report_audit_log(NULL, NULL, NULL, NULL, NULL, NULL, 10);
```

## 12. Database Backup and Restore

The backup utility requires Node.js and the PostgreSQL client tools (`pg_dump`
and `pg_restore`) on `PATH`. Set `DATABASE_URL` in the current terminal session
using a direct connection or session-mode pooler connection from Supabase. Do
not put the connection string in source control or pass it as a command-line
argument.

Create and verify a compressed custom-format backup:

```sh
node scripts/database-backup.mjs backup
```

By default, the archive is written under `backups/`, which is ignored by Git.
An output path may be provided as an optional second argument.

Restore an archive:

```sh
node scripts/database-backup.mjs restore backups/hope-public-<timestamp>.dump
```

Restore replaces objects in the target database's `public` schema and requires
typing the exact target host, port, and database name to confirm. It is
transactional, stops on the first error, and does not drop the `public` schema
itself or restore Supabase Auth, Storage, or other schemas. ACL and default
privilege entries are intentionally skipped; review grants separately after
restoring. Use only a trusted archive and verify the target before confirming.
Test restoration against a disposable development database before relying on it
for recovery.

The backup and restore procedure was verified against the local Supabase
database on a clean migration rebuild. The custom-format archive was created,
validated with `pg_restore --list`, restored into a disposable database, and
checked for the expected customers, sales, audit rows, payment balances, and
audit-query results.

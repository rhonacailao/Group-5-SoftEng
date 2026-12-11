-- Soft delete for the Human Resources lookup tables: job and department.
-- A deleted job or department is never removed: deleted_at is filled (status Inactive) and emptied again on restore.
-- Same idea as 20261211090000_sales_soft_delete.sql. Karla: please review before applying to Supabase.
BEGIN;

ALTER TABLE job        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE department ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS job_deleted_at_idx        ON job (deleted_at)        WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS department_deleted_at_idx ON department (deleted_at) WHERE deleted_at IS NOT NULL;

COMMIT;

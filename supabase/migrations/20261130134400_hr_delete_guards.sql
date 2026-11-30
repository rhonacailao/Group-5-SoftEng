BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_employee_delete_with_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    jobhistory_count INTEGER;
    sales_count INTEGER;
    app_user_count INTEGER := 0;
BEGIN
    SELECT COUNT(*) INTO jobhistory_count
    FROM public.jobhistory
    WHERE empno = OLD.empno;

    SELECT COUNT(*) INTO sales_count
    FROM public.sales
    WHERE empno = OLD.empno;

    IF to_regclass('public.app_user') IS NOT NULL THEN
        SELECT COUNT(*) INTO app_user_count
        FROM public.app_user
        WHERE empno = OLD.empno;
    END IF;

    IF jobhistory_count > 0 OR sales_count > 0 OR app_user_count > 0 THEN
        RAISE EXCEPTION
            'Cannot delete employee %: % job history, % sales, and % app user record(s) still exist.',
            OLD.empno, jobhistory_count, sales_count, app_user_count
            USING ERRCODE = '23503',
                  HINT = 'Remove or reassign the dependent records first.';
    END IF;

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS employee_delete_guard ON public.employee;
CREATE TRIGGER employee_delete_guard
BEFORE DELETE ON public.employee
FOR EACH ROW
EXECUTE FUNCTION public.prevent_employee_delete_with_children();

CREATE OR REPLACE FUNCTION public.prevent_department_delete_with_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    jobhistory_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO jobhistory_count
    FROM public.jobhistory
    WHERE deptcode = OLD.deptcode;

    IF jobhistory_count > 0 THEN
        RAISE EXCEPTION
            'Cannot delete department %: % job history record(s) still exist.',
            OLD.deptcode, jobhistory_count
            USING ERRCODE = '23503',
                  HINT = 'Remove or reassign the dependent job history records first.';
    END IF;

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS department_delete_guard ON public.department;
CREATE TRIGGER department_delete_guard
BEFORE DELETE ON public.department
FOR EACH ROW
EXECUTE FUNCTION public.prevent_department_delete_with_children();

CREATE OR REPLACE FUNCTION public.prevent_job_delete_with_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    jobhistory_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO jobhistory_count
    FROM public.jobhistory
    WHERE jobcode = OLD.jobcode;

    IF jobhistory_count > 0 THEN
        RAISE EXCEPTION
            'Cannot delete job %: % job history record(s) still exist.',
            OLD.jobcode, jobhistory_count
            USING ERRCODE = '23503',
                  HINT = 'Remove or reassign the dependent job history records first.';
    END IF;

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS job_delete_guard ON public.job;
CREATE TRIGGER job_delete_guard
BEFORE DELETE ON public.job
FOR EACH ROW
EXECUTE FUNCTION public.prevent_job_delete_with_children();

COMMIT;

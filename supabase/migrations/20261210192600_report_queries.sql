BEGIN;

CREATE OR REPLACE FUNCTION public.report_product_master_list()
RETURNS TABLE (
    prodcode VARCHAR,
    description VARCHAR,
    unit VARCHAR,
    current_price DECIMAL,
    status TEXT
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
    SELECT
        p.prodcode,
        p.description,
        p.unit,
        ph.unitprice AS current_price,
        CASE
            WHEN p.deleted_at IS NULL THEN 'Active'
            ELSE 'Inactive'
        END AS status
    FROM public.product AS p
    LEFT JOIN LATERAL (
        SELECT ph.unitprice
        FROM public.pricehist AS ph
        WHERE ph.prodcode = p.prodcode
          AND ph.effdate <= CURRENT_DATE
        ORDER BY ph.effdate DESC
        LIMIT 1
    ) AS ph ON true
    ORDER BY p.prodcode;
$$;

CREATE OR REPLACE FUNCTION public.report_active_employees()
RETURNS TABLE (
    empno VARCHAR,
    lastname VARCHAR,
    firstname VARCHAR,
    gender CHAR,
    birthdate DATE,
    hiredate DATE
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
    SELECT
        e.empno,
        e.lastname,
        e.firstname,
        e.gender,
        e.birthdate,
        e.hiredate
    FROM public.employee AS e
    WHERE e.sepdate IS NULL
    ORDER BY e.lastname, e.firstname, e.empno;
$$;

CREATE OR REPLACE FUNCTION public.report_all_employees()
RETURNS TABLE (
    empno VARCHAR,
    lastname VARCHAR,
    firstname VARCHAR,
    gender CHAR,
    birthdate DATE,
    hiredate DATE,
    sepdate DATE
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
    SELECT
        e.empno,
        e.lastname,
        e.firstname,
        e.gender,
        e.birthdate,
        e.hiredate,
        e.sepdate
    FROM public.employee AS e
    ORDER BY e.lastname, e.firstname, e.empno;
$$;

CREATE OR REPLACE FUNCTION public.report_employee_job_history(
    p_empno VARCHAR
)
RETURNS TABLE (
    empno VARCHAR,
    effdate DATE,
    jobcode VARCHAR,
    job_description VARCHAR,
    salary DECIMAL,
    deptcode VARCHAR,
    department_name VARCHAR
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
    SELECT
        jh.empno,
        jh.effdate,
        jh.jobcode,
        j.jobdesc AS job_description,
        jh.salary,
        jh.deptcode,
        d.deptname AS department_name
    FROM public.jobhistory AS jh
    JOIN public.job AS j ON j.jobcode = jh.jobcode
    LEFT JOIN public.department AS d ON d.deptcode = jh.deptcode
    WHERE jh.empno = p_empno
    ORDER BY jh.effdate DESC, jh.jobcode;
$$;

CREATE OR REPLACE FUNCTION public.report_top_customers(
    p_start_date DATE,
    p_end_date DATE,
    p_top_n INTEGER DEFAULT 10
)
RETURNS TABLE (
    custno VARCHAR,
    custname VARCHAR,
    transaction_count INTEGER,
    sales_total DECIMAL
)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF p_start_date IS NULL OR p_end_date IS NULL THEN
        RAISE EXCEPTION 'Start and end dates are required.';
    END IF;
    IF p_start_date > p_end_date THEN
        RAISE EXCEPTION 'Start date must be on or before end date.';
    END IF;
    IF p_top_n IS NULL OR p_top_n < 1 THEN
        RAISE EXCEPTION 'Top N must be greater than zero.';
    END IF;

    RETURN QUERY
    SELECT
        c.custno,
        c.custname,
        COUNT(st.transno)::integer AS transaction_count,
        ROUND(SUM(st.sales_total), 2)::numeric(12,2) AS sales_total
    FROM public.customer AS c
    JOIN public.sales_totals AS st ON st.custno = c.custno
    WHERE st.salesdate BETWEEN p_start_date AND p_end_date
    GROUP BY c.custno, c.custname
    ORDER BY sales_total DESC, c.custname, c.custno
    LIMIT p_top_n;
END;
$$;

CREATE OR REPLACE FUNCTION public.report_top_products(
    p_start_date DATE,
    p_end_date DATE,
    p_top_n INTEGER DEFAULT 10
)
RETURNS TABLE (
    prodcode VARCHAR,
    description VARCHAR,
    transaction_count INTEGER,
    quantity_sold DECIMAL,
    sales_amount DECIMAL
)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF p_start_date IS NULL OR p_end_date IS NULL THEN
        RAISE EXCEPTION 'Start and end dates are required.';
    END IF;
    IF p_start_date > p_end_date THEN
        RAISE EXCEPTION 'Start date must be on or before end date.';
    END IF;
    IF p_top_n IS NULL OR p_top_n < 1 THEN
        RAISE EXCEPTION 'Top N must be greater than zero.';
    END IF;

    RETURN QUERY
    SELECT
        p.prodcode,
        p.description,
        COUNT(DISTINCT sla.transno)::integer AS transaction_count,
        ROUND(SUM(sla.quantity), 2)::numeric(12,2) AS quantity_sold,
        ROUND(SUM(sla.line_amount), 2)::numeric(12,2) AS sales_amount
    FROM public.product AS p
    JOIN public.sales_line_amounts AS sla ON sla.prodcode = p.prodcode
    WHERE sla.salesdate BETWEEN p_start_date AND p_end_date
    GROUP BY p.prodcode, p.description
    ORDER BY sales_amount DESC, quantity_sold DESC, p.description, p.prodcode
    LIMIT p_top_n;
END;
$$;

CREATE OR REPLACE FUNCTION public.report_top_sales(
    p_start_date DATE,
    p_end_date DATE,
    p_top_n INTEGER DEFAULT 10
)
RETURNS TABLE (
    transno VARCHAR,
    salesdate DATE,
    custno VARCHAR,
    custname VARCHAR,
    empno VARCHAR,
    employee_name VARCHAR,
    sales_total DECIMAL
)
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF p_start_date IS NULL OR p_end_date IS NULL THEN
        RAISE EXCEPTION 'Start and end dates are required.';
    END IF;
    IF p_start_date > p_end_date THEN
        RAISE EXCEPTION 'Start date must be on or before end date.';
    END IF;
    IF p_top_n IS NULL OR p_top_n < 1 THEN
        RAISE EXCEPTION 'Top N must be greater than zero.';
    END IF;

    RETURN QUERY
    SELECT
        st.transno,
        st.salesdate,
        st.custno,
        c.custname,
        st.empno,
        (e.firstname || ' ' || e.lastname)::varchar AS employee_name,
        st.sales_total
    FROM public.sales_totals AS st
    LEFT JOIN public.customer AS c ON c.custno = st.custno
    LEFT JOIN public.employee AS e ON e.empno = st.empno
    WHERE st.salesdate BETWEEN p_start_date AND p_end_date
    ORDER BY st.sales_total DESC, st.salesdate, st.transno
    LIMIT p_top_n;
END;
$$;

REVOKE ALL ON FUNCTION public.report_product_master_list()
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_active_employees()
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_all_employees()
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_employee_job_history(VARCHAR)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_top_customers(DATE, DATE, INTEGER)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_top_products(DATE, DATE, INTEGER)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_top_sales(DATE, DATE, INTEGER)
    FROM PUBLIC, anon, authenticated;

COMMIT;

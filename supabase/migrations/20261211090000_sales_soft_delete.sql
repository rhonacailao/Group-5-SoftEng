-- S4-DEV-07: soft delete and restore for sales.
-- A sale is never removed: deleted_at is set (status Inactive) and emptied again on restore,
-- so the number, its lines and its payments stay linked and the sale can come back unchanged.
-- The sales tables have no status column, so Active/Inactive is derived from deleted_at,
-- exactly like customer and product (20261115131700_customer_product_active_views.sql).
BEGIN;

ALTER TABLE public.sales
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS sales_active_transno_idx
    ON public.sales (transno)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS sales_deleted_at_idx
    ON public.sales (deleted_at)
    WHERE deleted_at IS NOT NULL;

CREATE OR REPLACE VIEW public.active_sales
WITH (security_invoker = true) AS
SELECT transno, salesdate, custno, empno
FROM public.sales
WHERE deleted_at IS NULL;

COMMENT ON COLUMN public.sales.deleted_at IS
    'Soft delete: NULL = Active sale, a timestamp = Inactive (deleted) sale. Restore empties it.';

-- Totals and balances are about ACTIVE sales only, so a soft-deleted sale stops counting
-- everywhere the money is added up (sales totals, payment balances and the reports built on them).
CREATE OR REPLACE VIEW public.sales_line_amounts
WITH (security_invoker = true) AS
SELECT
    s.transno,
    s.salesdate,
    sd.prodcode,
    COALESCE(sd.quantity, 0)::numeric(10,2) AS quantity,
    ph.unitprice,
    ROUND(
        COALESCE(sd.quantity, 0) * COALESCE(ph.unitprice, 0),
        2
    )::numeric(12,2) AS line_amount
FROM public.sales AS s
JOIN public.salesdetail AS sd
    ON sd.transno = s.transno
LEFT JOIN LATERAL (
    SELECT ph.unitprice
    FROM public.pricehist AS ph
    WHERE ph.prodcode = sd.prodcode
      AND ph.effdate <= s.salesdate
    ORDER BY ph.effdate DESC
    LIMIT 1
) AS ph ON true
WHERE s.deleted_at IS NULL;

CREATE OR REPLACE VIEW public.sales_totals
WITH (security_invoker = true) AS
SELECT
    s.transno,
    s.salesdate,
    s.custno,
    s.empno,
    COALESCE(ROUND(SUM(sla.line_amount), 2), 0)::numeric(12,2) AS sales_total,
    COUNT(sla.prodcode)::integer AS line_count
FROM public.sales AS s
LEFT JOIN public.sales_line_amounts AS sla
    ON sla.transno = s.transno
WHERE s.deleted_at IS NULL
GROUP BY s.transno, s.salesdate, s.custno, s.empno;

-- A soft-deleted sale no longer blocks its customer or its products: only ACTIVE sales count
-- as children (supersedes the counts in 20261121140500_child_record_delete_guards.sql).
CREATE OR REPLACE FUNCTION public.prevent_customer_delete_with_sales()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    child_count INTEGER;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT COUNT(*) INTO child_count
    FROM public.sales
    WHERE custno = OLD.custno AND deleted_at IS NULL;

    IF child_count > 0 THEN
        RAISE EXCEPTION 'Cannot delete customer %: % active sales record(s) still exist.',
            OLD.custno, child_count
            USING ERRCODE = '23503',
                  HINT = 'Remove or reassign the dependent sales records first.';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_product_delete_with_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    sales_count INTEGER;
    price_count INTEGER;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT COUNT(*) INTO sales_count
    FROM public.salesdetail d
    JOIN public.sales s ON s.transno = d.transno
    WHERE d.prodcode = OLD.prodcode AND s.deleted_at IS NULL;

    SELECT COUNT(*) INTO price_count
    FROM public.pricehist
    WHERE prodcode = OLD.prodcode;

    IF sales_count > 0 OR price_count > 0 THEN
        RAISE EXCEPTION 'Cannot delete product %: % sales detail and % price history record(s) still exist.',
            OLD.prodcode, sales_count, price_count
            USING ERRCODE = '23503',
                  HINT = 'Remove or reassign the dependent sales and price history records first.';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$;

COMMIT;

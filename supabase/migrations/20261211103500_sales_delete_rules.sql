-- Sales are soft deleted, while hard deletes remain blocked when historical children exist.
BEGIN;

ALTER TABLE public.sales
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.prevent_sales_delete_with_children()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    detail_count INTEGER;
    payment_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO detail_count
    FROM public.salesdetail
    WHERE transno = OLD.transno;

    SELECT COUNT(*) INTO payment_count
    FROM public.payment
    WHERE transno = OLD.transno;

    IF detail_count > 0 OR payment_count > 0 THEN
        RAISE EXCEPTION
            'Cannot delete sale %: % sales detail and % payment record(s) still exist.',
            OLD.transno, detail_count, payment_count
            USING ERRCODE = '23503',
                  HINT = 'Soft delete the sale instead, or remove its detail/payment records first.';
    END IF;

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS sales_delete_guard ON public.sales;
CREATE TRIGGER sales_delete_guard
BEFORE DELETE ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.prevent_sales_delete_with_children();

CREATE INDEX IF NOT EXISTS sales_active_date_idx
    ON public.sales (salesdate DESC, transno DESC)
    WHERE deleted_at IS NULL;

COMMIT;

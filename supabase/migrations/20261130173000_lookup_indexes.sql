BEGIN;

CREATE INDEX IF NOT EXISTS sales_custno_idx
    ON public.sales (custno);
CREATE INDEX IF NOT EXISTS sales_empno_idx
    ON public.sales (empno);
CREATE INDEX IF NOT EXISTS sales_salesdate_idx
    ON public.sales (salesdate);

CREATE INDEX IF NOT EXISTS jobhistory_jobcode_idx
    ON public.jobhistory (jobcode);
CREATE INDEX IF NOT EXISTS jobhistory_deptcode_idx
    ON public.jobhistory (deptcode);

CREATE INDEX IF NOT EXISTS salesdetail_prodcode_idx
    ON public.salesdetail (prodcode);
CREATE INDEX IF NOT EXISTS payment_transno_idx
    ON public.payment (transno);
CREATE INDEX IF NOT EXISTS pricehist_prodcode_effdate_desc_idx
    ON public.pricehist (prodcode, effdate DESC);

COMMIT;

BEGIN;

-- Aggregates payments per transaction before combining them with sales totals.
CREATE OR REPLACE VIEW public.sales_payment_balances
WITH (security_invoker = true) AS
SELECT
    st.transno,
    st.salesdate,
    st.custno,
    st.empno,
    st.sales_total,
    COALESCE(p.amount_paid, 0)::numeric(12,2) AS amount_paid,
    ROUND(st.sales_total - COALESCE(p.amount_paid, 0), 2)::numeric(12,2) AS balance_due,
    COALESCE(p.payment_count, 0)::integer AS payment_count
FROM public.sales_totals AS st
LEFT JOIN (
    SELECT
        pay.transno,
        SUM(COALESCE(pay.amount, 0)) AS amount_paid,
        COUNT(*)::integer AS payment_count
    FROM public.payment AS pay
    WHERE pay.transno IS NOT NULL
    GROUP BY pay.transno
) AS p
    ON p.transno = st.transno;

-- Includes customers without sales so their totals consistently appear as zero.
CREATE OR REPLACE VIEW public.customer_payment_balances
WITH (security_invoker = true) AS
SELECT
    c.custno,
    c.custname,
    COUNT(spb.transno)::integer AS transaction_count,
    COALESCE(ROUND(SUM(spb.sales_total), 2), 0)::numeric(12,2) AS sales_total,
    COALESCE(ROUND(SUM(spb.amount_paid), 2), 0)::numeric(12,2) AS amount_paid,
    COALESCE(ROUND(SUM(spb.balance_due), 2), 0)::numeric(12,2) AS balance_due
FROM public.customer AS c
LEFT JOIN public.sales_payment_balances AS spb
    ON spb.custno = c.custno
GROUP BY c.custno, c.custname;

COMMENT ON VIEW public.sales_payment_balances IS
    'Per-transaction sales totals, recorded payments, and remaining balances.';
COMMENT ON VIEW public.customer_payment_balances IS
    'Per-customer totals for sales, recorded payments, and remaining balances.';

COMMIT;

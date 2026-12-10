BEGIN;

-- Resolves the unit price for each sales line on the transaction date.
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
) AS ph ON true;

-- Aggregates line amounts for each sales transaction.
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
GROUP BY s.transno, s.salesdate, s.custno, s.empno;

-- Provides one overall sales total across all sales records.
CREATE OR REPLACE VIEW public.overall_sales_total
WITH (security_invoker = true) AS
SELECT
    COALESCE(ROUND(SUM(sales_total), 2), 0)::numeric(12,2) AS overall_sales_total,
    COUNT(*)::integer AS sales_record_count
FROM public.sales_totals;

COMMENT ON VIEW public.sales_line_amounts IS
    'Sales line quantities and amounts using the latest unit price effective on or before the sales date.';
COMMENT ON VIEW public.sales_totals IS
    'Per-transaction sales totals aggregated from sales line amounts.';
COMMENT ON VIEW public.overall_sales_total IS
    'Overall sales total across all sales records.';

COMMIT;

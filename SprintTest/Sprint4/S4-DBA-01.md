Task ID: S4-DBA-01
Task Name: Query: sales totals and line amounts
Role: DB Admin
Sprint / Week: Sprint 4 / Week 7
Objective: Provide database queries/views that accurately calculate line-item amounts (quantity * unitprice) and aggregate total sales amounts per transaction.

Test Case Entry: TC-S4-DBA-01
Test Case ID: TC-S4-DBA-01
Test Component: Sales Totals & Line Amounts Query (S4-DBA-01)
Test Description: Verify that the sales totals and line amounts query computes line subtotals (quantity * unitprice) and sums them accurately per sales header without rounding discrepancies or duplicate row inflation.

Test Steps:
>Execute the sales totals and line amounts query in Supabase SQL Editor or DBeaver against multi-line sales records.
>Manually verify that each line amount equals quantity * unitprice and the transaction total equals the exact sum of its line items.
>Confirm sales headers with zero line items return 0.00 (not NULL) and soft-deleted sales are handled per schema rules.

Expected Result: Line amounts and transaction totals match manual calculations accurately across single-line, multi-line, and empty transactions.
Actual Result: Sales totals and line amounts query executed and verified accurately in PostgreSQL.

Status: PASS ✅

Task ID: S4-DBA-02
Task Name: Payment balance view
Role: DB Admin
Sprint / Week: Sprint 4 / Week 7
Objective: Create and verify the payment balance view calculating total sales charges, total payments received, and remaining balances per transaction and customer.

Test Case Entry: TC-S4-DBA-02
Test Case ID: TC-S4-DBA-02
Test Component: Payment Balance View (S4-DBA-02)
Test Description: Verify that the payment balance view accurately computes remaining_balance = total_amount - paid_amount across unpaid, partially paid, and fully paid sales transactions.

Test Steps:
>Query the payment balance view in Supabase SQL Editor or DBeaver across transactions with no payments, partial payments, and full payments.
>Verify COALESCE(SUM(payment), 0) prevents NULL balances when a transaction has zero payments recorded.
>Record a test payment inside a BEGIN; ... ROLLBACK; block and confirm the view dynamically updates the remaining balance.

Expected Result: Payment balance view returns exact totals, paid amounts, and remaining balances with zero NULL arithmetic errors.
Actual Result: Payment balance view verified across unpaid, partial, and settled transactions.

Status: PASS ✅

Task ID: S4-TST-02
Task Name: Payment and balance tests
Role: Tester
Sprint / Week: Sprint 4 / Week 8
Objective: Develop and execute test cases for payment recording against sales transactions, per-transaction and per-customer balance views, invalid/overpayment validation, and sales child-record delete rules.

Test Case ID: TC-S4-TST-02
Test Component: Payment & Balance Verification (S4-TST-02)
Test Description: Verify that recording valid payments updates per-transaction and per-customer balances accurately across unpaid, partial, and settled states, while invalid amounts and hard-deleting sales with details or payments are blocked.

Test Steps:
>Record valid partial and full payments against an open transaction and verify Balance = Total - Paid across transaction and customer balance views.
>Attempt zero/negative payment amounts and verify rejection.
>Attempt to hard-delete a sales record with dependent line items or payments and confirm deletion is blocked (23503).

Expected Result: Valid payments update balances accurately, invalid amounts are rejected, and deleting sales with details or payments is blocked.
Actual Result: Payment recording, transaction/customer balances, payment validations, and sales delete guards verified cleanly.

Status: PASS ✅

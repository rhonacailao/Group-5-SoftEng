Task ID: S4-DEV-03
Task Name: Record payment against a transaction
Role: Developer
Sprint / Week: Sprint 4 / Week 8
Objective: Implement payment recording against a sales transaction so payments persist accurately, update remaining balances, and respect validation and permission checks.



Test Case ID: TC-S4-DEV-03
Test Component: Record Payment Against Transaction (S4-DEV-03)
Test Description: Verify that recording a valid payment against a sales transaction saves properly and updates the transaction balance, while invalid/negative amounts and unauthorized requests are rejected.

Test Steps:
>Select an open sales transaction with an outstanding balance and record a valid partial or full payment.
>Confirm the payment persists and reduces the transaction's remaining balance accurately.
>Attempt to submit zero/negative payment amounts or an unauthorized payment request and verify rejection.

Expected Result: Valid payments save cleanly and reduce the transaction balance, while invalid amounts or unauthorized calls (403 Forbidden) are rejected.
Actual Result: Payment recording, remaining balance updates, invalid amount rejections, and 403 Forbidden permission checks verified cleanly.

Status: PASS ✅

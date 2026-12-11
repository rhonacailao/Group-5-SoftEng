Task ID: S4-DEV-06
Task Name: Balance view per transaction and customer
Role: Developer
Sprint / Week: Sprint 4 / Week 8
Objective: Provide accurate balance views per sales transaction and per customer reflecting total sales charges minus recorded payments.

Test Case ID: TC-S4-DEV-06
Test Component: Balance View per Transaction & Customer (S4-DEV-06)
Test Description: Verify that per-transaction and per-customer balances compute accurately as sales totals minus payments and update immediately after new sales or payment entries.

Test Steps:

>Inspect a sales transaction and its associated customer in the balance view and verify Balance = Total Amount - Paid Amount.
>Record a new payment against that transaction (S4-DEV-03) and refresh the transaction and customer balance views.
>Confirm both the per-transaction balance and the customer's aggregate balance update accurately across unpaid, partially paid, and settled states.

Expected Result: Transaction and customer balances match calculated totals minus payments across all payment states.
Actual Result: Per-transaction and per-customer balances verified across unpaid, partial, and settled payment states.
Status: PASS ✅

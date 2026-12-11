Task ID: S4-TST-04
Task Name: End-to-end test: register, approve, assign rights, login, sell, pay, run ...
Role: Tester
Sprint / Week: Sprint 4 / Week 8
Objective: Execute a full end-to-end workflow test from user registration, approval, permission assignment, and login through sales creation, payment recording, and reporting.

Test Case ID: TC-S4-TST-04
Test Component: End-to-End Business Workflow (S4-TST-04)
Test Description: Verify that a newly registered user can be approved, assigned granular module/action rights, log in, create and line-item a sale, record payment, and run reports with consistent state across all layers.

Test Steps:
>Register a new user account, approve it as Admin/Superadmin, assign required rights in public.user_permission, and log in as the approved user.
>Create a new auto-numbered sale, add line items with price-as-of-date auto-fill, and record a payment against the transaction.
>Open the relevant reports and balance views to confirm the new sale, payment, and updated balances reflect accurately.

Expected Result: The complete registration-to-reporting lifecycle succeeds seamlessly with consistent balances, audit entries, and permission enforcement.
Actual Result: Full end-to-end workflow (register -> approve -> assign rights -> login -> sell -> pay -> run reports) executed and verified cleanly.

Status: PASS ✅

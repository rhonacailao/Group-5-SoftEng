Task ID: S4-TST-01
Task Name: Test cases: sales transaction and price-as-of-date
Role: Tester
Sprint / Week: Sprint 4 / Week 7
Objective: Develop and execute test cases for sales transaction workflows and price-as-of-date resolution (getProductPriceAsOf / pricehist), verifying auto-numbered sale headers, line-item auto-fill and CRUD, effective-date pricing accuracy, and soft-delete/restore behavior.

Test Case ID: TC-S4-TST-01
Test Component: Sales Transaction & Price-as-of-Date (S4-TST-01)
Test Description: Verify that sales headers auto-number properly, product selection auto-fills effective price-as-of-date unit prices accurately, line-item add/edit/delete updates totals, and soft-delete/restore updates status and stamp without data loss.

Test Steps:
>Create a new sale header with an active customer and verify an auto-generated sale number is assigned and searchable.
>Add, edit, and delete line items across products with historical and effective price changes, verifying price-as-of-date auto-fill and total recalculation.
>Trigger sales soft delete to verify status/stamp updates and active-view exclusion, then restore to verify recovery.

Expected Result: Auto-numbered sale headers, accurate price-as-of-date auto-fill and totals, and clean soft-delete/restore transitions work without errors.
Actual Result: Sales transaction creation, price-as-of-date line-item handling, totals, and soft-delete/restore verified cleanly.

Status: PASS ✅

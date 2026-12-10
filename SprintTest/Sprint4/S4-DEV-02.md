Task Details: S4-DEV-02
Task ID: S4-DEV-02
Task Name: Sale details: add, edit and delete line items (product, quantity); auto-fill
Role: Developer
Sprint / Week: Sprint 4 / Week 7
Objective: Implement line-item CRUD (salesdetail) for sales transactions—including product selection, auto-filled pricing/unit details, quantity updates, and line-item removal with total recalculation.


Test Case ID: TC-S4-DEV-02
Test Component: Sale Details Line Items & Auto-Fill (S4-DEV-02)
Test Description: Verify that selecting a product auto-fills relevant pricing/item fields, and adding, editing, or deleting line items updates line subtotals and transaction totals accurately.

Test Steps:
>Open a sale transaction, select an active product, and confirm price/unit details auto-fill based on effective pricing rules (pricehist).
>Enter a valid quantity, add the line item, and verify the line amount and sale total calculate properly.
>Edit a line item's quantity, delete a line item, and confirm totals recalculate and persist cleanly.

Actual Result: Product auto-fill and line-item add, edit, and delete operations verified with accurate subtotal and transaction total recalculation.
Status: PASS ✅

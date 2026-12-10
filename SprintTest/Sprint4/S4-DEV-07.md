Task ID: S4-DEV-07
Task Name: Sales soft delete and restore with status and stamp; Sale and Sale Detail rights enforced
Role: Developer
Sprint / Week: Sprint 4 / Week 7-8

Test Case Entry: TC-S4-DEV-07
Test Case ID: TC-S4-DEV-07
Test Component: Sales Soft Delete / Restore, Status, Stamp and Rights (S4-DEV-07)

Test Description: Verify that a sale can be soft-deleted and restored behind the SALE_DELETE right only, that its status moves between Active and Inactive, that the stamp and audit log record DELETED/RESTORED with who and when, that Sale Detail rights (and SALE_EDIT for payments) are still enforced and cannot change a deleted sale, and that no other right can delete or restore a sale.

Test Steps:
>Call DELETE /api/sales/:transNo and PATCH /api/sales/:transNo/restore anonymously, with no rights, with each of the other six Sales rights, with another module's Delete right, as an admin with no rights, with SALE_DELETE, and as superadmin; confirm only SALE_DELETE and superadmin succeed and that removing the right takes effect on the very next request.
>Delete a sale with lines and a payment; confirm the row, its lines and its payments are kept, the sale leaves the Active list, appears under Inactive (and All), and the tab counts move by one.
>Delete the same sale again (409 ALREADY_DELETED); restore a sale that is not deleted (409 NOT_DELETED); use unknown or badly shaped numbers (404); pass a bad status filter (400).
>While the sale is deleted, open it with a Sale Detail right (readable, lines present), then try to add/edit/delete a line and record a payment (all 409 SALE_INACTIVE); restore the sale and confirm its lines can be changed again.
>As superadmin, confirm the stamp reads DELETED after the delete and RESTORED after the restore, with the acting user and date; confirm a normal user gets no stamp. Confirm the audit log holds one DELETE and one RESTORE row with the status before and after, and that refused requests write nothing.
>Confirm a customer whose only sale is deleted can now be deleted, and a product used only by a deleted sale can now be deleted, while an active sale still blocks both.
>Run the automated suite: backend/test/saleDelete.test.js.

Expected Result: Only SALE_DELETE (or superadmin) deletes/restores; the sale survives with lines and payments, shows Inactive under the Inactive tab, is read-only while deleted, returns to Active on restore, and its stamp/audit trail show DELETED then RESTORED by the acting user. Sale Detail and payment rights behave exactly as before on active sales.

Actual Result: Automated tests executed against an in-memory PostgreSQL database (backend/test/saleDelete.test.js). All 34 S4-DEV-07 cases pass; the full backend suite passes 1665/1665 and the frontend production build succeeds. Frontend lint shows 2 pre-existing errors in files this task did not touch (LineItemFormModal.tsx, SalesDetailPage.tsx).

Status: PASS ✅

Evidence: backend/test/saleDelete.test.js (S4-DEV-07 suites: permissions, soft delete, restore, audit log and stamp, integration with customer/product deletes and the sales views)

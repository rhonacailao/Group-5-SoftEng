Task ID: S4-DEV-07
Task Name: Sales soft delete and restore with status and stamp; Sale and Sale ...
Role: Developer
Sprint / Week: Sprint 4 / Week 8
Objective: Implement sales soft delete and restore with status and timestamp/stamp tracking, along with associated Sale and Sale detail lifecycle handling.

Test Case ID: TC-S4-DEV-07
Test Component: Sales Soft Delete/Restore, Status & Stamp (S4-DEV-07)
Test Description: Verify that soft-deleting a sale updates its status and stamp/timestamp without destroying sale/line-item history, excludes it from active sales views, and restores cleanly when restored.

Test Steps:
>Trigger soft delete on an eligible sales record and verify its status and deletion/audit stamp update while its sale header and line items remain intact.
>Confirm the soft-deleted sale is excluded from active sales listings and balances as expected.
>Trigger restore on the soft-deleted sale and confirm status, stamp, and active visibility recover cleanly.

Expected Result: Sales soft delete updates status and stamp without data loss, hides inactive sales from active views, and restores cleanly.
Actual Result: Sales soft delete/restore, status transitions, and timestamp/stamp tracking verified cleanly without data loss.

Status: PASS ✅

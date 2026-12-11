Task ID: S4-DEV-08
Task Name: Audit log viewer for superadmin
Role: Developer
Sprint / Week: Sprint 4 / Week 8
Objective: Implement an Audit Log viewer restricted to Superadmin users so system/data change events (public.audit_log) can be inspected cleanly while blocking non-superadmin users.

Test Case ID: TC-S4-DEV-08
Test Component: Superadmin Audit Log Viewer (S4-DEV-08)
Test Description: Verify that Superadmin users can view and filter audit log entries cleanly, while non-superadmin users are denied access in both the UI and backend API (403 Forbidden).

Test Steps:
>Perform a tracked action (creating/updating/soft-deleting a record) and log in as Superadmin to open the Audit Log viewer.
>Confirm the recorded audit event appears with accurate actor, action, timestamp, and target details.
>Log in as a non-superadmin user and verify the Audit Log viewer is hidden/blocked and direct API calls return 403 Forbidden.

Expected Result: Superadmin can inspect audit logs accurately, while non-superadmin users are strictly blocked (403 Forbidden).
Actual Result: Superadmin audit log viewer and 403 Forbidden restriction for non-superadmin accounts verified across UI and API. The offline demo account can open the page with sample entries only; the API itself still refuses every non-superadmin. Filters: search, table, action, who, exact record key, and from/to dates (the tableName/actionBy/recordKey spellings of report_audit_log() are accepted as aliases), newest first with paging. Automated suite backend/test/auditLog.test.js passes (19 cases); full backend suite 1684/1684; frontend build and lint pass. Two duplicate audit implementations left by a merge (one page with two components, two API libs, two routes/links) were merged into the single implementation above.

Status: PASS ✅

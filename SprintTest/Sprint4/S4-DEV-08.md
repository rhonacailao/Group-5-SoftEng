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
Actual Result: Superadmin audit log viewer and 403 Forbidden restriction for non-superadmin accounts verified across UI and API.

Status: PASS ✅

Task ID: S4-DEV-04
Task Name: Reports module, part 1: Product Master List, Active Employees, All ...
Role: Developer
Sprint / Week: Sprint 4 / Week 8
Objective: Build Part 1 of the Reports module covering Product Master List, Active Employees, and remaining baseline directory/master reports with accurate filtering and role permissions

Test Case ID: TC-S4-DEV-04
Test Component: Reports Module — Part 1 (S4-DEV-04)
Test Description: Verify that Part 1 reports (Product Master List, Active Employees, and full report set) render accurate data aligned with active/soft-delete rules and enforce report view permissions.

Test Steps:
>Log in as a user with report access and open the Product Master List, Active Employees, and remaining Part 1 reports.
>Cross-check displayed rows against active products (deleted_at IS NULL) and active employees (non-separated employees).
>Log in as a user without report permissions and confirm access is blocked.

Expected Result: Reports display accurate records matching system state, and unauthorized users cannot view restricted reports.
Actual Result: Part 1 reports rendered accurate active records and enforced report view permissions across UI and API endpoints.

Status: PASS ✅

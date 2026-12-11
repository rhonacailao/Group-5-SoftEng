Task ID: S4-TST-03
Task Name: Report tests: all seven reports (date range, Top N, per-report rights, ...
Role: Tester
Sprint / Week: Sprint 4 / Week 8
Objective: Develop and execute test cases covering all seven reports, verifying date-range filters, Top N rankings, active/soft-delete accuracy, and per-report permission enforcement.

Test Case ID: TC-S4-TST-03
Test Component: All Seven Reports Suite (S4-TST-03)
Test Description: Verify that all seven reports return accurate figures and rankings, respect start/end date filters and Top N limits, and block unauthorized users per report permission rights.

Test Steps:
>Open all seven reports and verify row counts, totals, and active/soft-deleted record filtering against underlying tables.
>Test date-range filters (including boundary and invalid/inverted dates) and Top N limits on ranked reports (Top Customers, Top Products, Top Sales).
>Test with accounts missing specific report rights and confirm restricted reports are hidden or blocked (403 Forbidden).

Expected Result: All seven reports render accurate data for selected date ranges and Top N limits, and per-report rights block unauthorized access.
Actual Result: All seven reports verified across data accuracy, date ranges, Top N rankings, and per-report permissions.

Status: PASS ✅

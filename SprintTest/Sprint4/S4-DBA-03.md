Task ID: S4-DBA-03
Task Name: Report queries: master list, active/all employees, employee job history, ...
Role: DB Admin
Sprint / Week: Sprint 4 / Week 7
Objective: Implement and verify database report queries covering Product/Customer master lists, active vs. all employees, employee job history, and sales analytics reports.

Test Case ID: TC-S4-DBA-03
Test Component: Database Report Queries (S4-DBA-03)
Test Description: Verify that report queries return accurate rows, proper filtering between active (deleted_at IS NULL) and all records, and chronological employee job history ordering without cartesian join duplication.

Test Steps:
>Execute the master list, active employees, all employees, and employee job history report queries in Supabase SQL Editor or DBeaver.
>Compare row counts and field values against base tables (product, customer, employee, jobhistory) to ensure active filters exclude soft-deleted/separated rows while "all" reports include them.
>Verify employee job history and top-sales/customer/product report queries order and aggregate rows accurately.

Expected Result: All report queries return accurate, deduplicated datasets matching active/all filter specifications and chronological/ranking rules.
Actual Result: Report queries verified cleanly across master lists, employee directories, job history, and sales summaries.

Status: PASS ✅

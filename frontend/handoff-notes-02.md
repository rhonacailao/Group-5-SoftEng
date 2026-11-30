# Handoff: HR Employees tab

## What was done
- Employees tab is now a full table (Emp no., names, gender, birth/hire/sep dates, status, stamp, actions), and it is the default HR tab.
- Employees support add, edit, soft delete and restore, with database-style stamps.
- Each employee has a **History** button that opens a job history dialog (add, edit, delete, restore, Active/Inactive/All tabs).
- Demo data comes from `HopeDB_audit.sql`: 32 employees and 54 job history rows. Employee 00059 is seeded as deleted.
- The table is responsive: less important columns hide on small screens.

## How it works
- No separate employee panel. `LookupPanel` was made configurable, so Employees is another config beside Jobs and Departments.
- Job history is a `LookupPanel` inside a dialog.
- Jobs and Departments behave as before.

## Files
| File | Change |
|---|---|
| `components/LookupPanel.tsx` | New config options (`columns`, `fields`, `autoCode`, `rowLabel`, `deleteNote`, `addLabel`, `searchable`, `showTitle`, `pageSize`), `rowActions` prop, `hideBelow` columns, encoded row codes in URLs |
| `components/LookupDialog.tsx` | Renders a list of fields (text, date, select) instead of a fixed code and name |
| `components/JobHistoryDialog.tsx` | **New.** Dialog hosting the history panel |
| `components/JobHistoryButton.tsx` | **New.** History button in each employee row |
| `lib/demoEmployees.ts` | **New.** Employee and job history demo stores |
| `lib/demoHumanResources.ts` | Generic types (`LookupRow`, `DemoStore`), exported `stamp` and `SEED_STAMP`, `EMPLOYEE` demo rights |
| `pages/HumanResourcesPage.tsx` | `employeeConfig`, Employees as default tab, History row action |

Delete these earlier files if copied: `EmployeesPanel`, `EmployeeDialog`, `HrModal`, `FormField`, `formStyles`.

## Rules to know
- An employee with active job history cannot be deleted (matches `trg_check_children`). Delete the history first.
- A history row's job and effective date are fixed after creation; only department and salary are editable.
- Employee numbers are system-assigned (`autoCode`).
- Restore needs the Delete right. The Stamp column shows only with the Delete right.

## To verify
- **Untested in the app.** Types were checked against stubs and the demo stores were run in Node.
- `LookupDialog` assumes `TextField` accepts `type="date"`. The select styling is a guess.
- Live API paths are assumptions: `/api/employees`, `/api/employees/:empNo/job-history`, `/api/employees/next-number` (returns `{ ok, code }`), and `PATCH .../restore`.
- The real `EMPLOYEE` tile needs `EMPLOYEE_ADD`, `EMPLOYEE_EDIT` and `EMPLOYEE_DELETE` rights.
- Salary shows as `$`; change to `₱` if needed.

## Tuning
- Responsive breakpoints are `hideBelow` per column in `employeeConfig` (`HumanResourcesPage.tsx`).
- Stamp column visibility is the `STAMP_CELL` constant in `LookupPanel.tsx`.

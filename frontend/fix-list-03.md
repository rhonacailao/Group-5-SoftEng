# Usability Review: HR Employees Tab

**Scope:** Employees table, add/edit dialog, delete/restore, Job History dialog, responsive behavior.
**Method:** Heuristic review of the code and the mock-up (Figures 15–17). **Not tested in a browser or with real users**, so treat findings as likely issues to verify, not confirmed ones.
**Severity:** 🔴 High (blocks or misleads) · 🟡 Medium (friction) · 🟢 Low (polish)

---

## What works well

- **Familiar pattern:** Employees, Jobs and Departments share one panel, so tabs, search, paging, Delete and Restore behave the same everywhere.
- **Safe deletes:** Delete asks for confirmation and is a soft delete. Restore is one click and needs no confirmation.
- **Clear empty states:** "No results", "No deleted employees" and "No employees yet" each have their own message.
- **Status is not color only:** Active/Inactive badges carry text, and deleted rows are shaded.
- **Locked fields are explained:** the employee number, job and effective date appear in the dialog subtitle instead of as disabled inputs.
- **Rights respected:** buttons, tabs, Status and Stamp appear only for users with the matching rights.

---

## Findings

| # | Sev | Area | Issue | Suggested fix |
|---|---|---|---|---|
| 1 | 🔴 | Delete | Most employees have job history, so **Delete leads to a confirm dialog and then an error**. The user learns the rule only after trying. | Show a small "n history records" hint, or disable Delete with an explanation. Link the error to the History dialog. |
| 2 | 🔴 | Forms | The server's **first error only** appears at the bottom of the dialog. With six fields, the user can't tell which one is wrong. | Show an error under each field and focus the first invalid one. |
| 3 | 🟡 | Mobile | Birth date, Sep date, Gender and Hire date are **hidden on small screens with no way to see them** except Edit. | Add a row "details" expander or move to the stacked-card layout (Option 2). |
| 4 | 🟡 | History | A **deleted employee's History dialog still shows Add History**. Clicking it fails. | Hide or disable Add when the employee is Inactive, with a short note. |
| 5 | 🟡 | Status | **Separated employees stay "Active"** (a Sep date does not change status). "Active" next to a past Sep date can confuse. | Rename the status labels, or show a "Separated" badge when a Sep date exists. |
| 6 | 🟡 | Dates | Native date pickers open on today's date, so choosing a **birth date means scrolling back decades**. | Allow typing, or use separate year/month/day inputs for birth date. |
| 7 | 🟡 | Salary | Free-text field with no format hint or thousands separator. Currency (`$`) is hard-coded. | Add a numeric input with a currency prefix and format on blur. |
| 8 | 🟡 | History | Nothing marks the **current job** among past ones. | Add a "Current" badge on the latest active row. |
| 9 | 🟡 | Actions | Three buttons per row **wrap** on narrow screens and can push the table taller. | Collapse into a "⋯" menu below `md`. |
| 10 | 🟢 | Add flow | Add Employee shows the number only in the subtitle, so users may not notice it is auto-assigned. | Add "Number is assigned automatically" under the subtitle. |
| 11 | 🟢 | Loading | Loading is plain text. The table jumps when data arrives. | Use skeleton rows. |
| 12 | 🟢 | Dates | Dates show as `YYYY-MM-DD` (matches the database, less friendly for staff). | Show `Mar 1, 2020` in the table and keep ISO in forms. |
| 13 | 🟢 | Demo | Demo changes vanish on refresh, with no warning. | The existing "Demo" label could say "changes reset on refresh". |

---

## Accessibility checks to run

- **Tabs:** they use `role="tab"` but I did not add arrow-key navigation, so test with the keyboard.
- **Nested dialogs:** History opens Add/Edit and Confirm on top of it. Check focus returns to the right button and Escape closes only the top dialog.
- **Select and date fields:** the select styling is a guess (`TextField` was not available), so verify contrast and focus rings.
- **Row buttons:** they have per-row `aria-label`s (e.g. "Edit Maria Santos"), which is good. Confirm screen readers announce the status change after Delete/Restore.
- **Touch targets:** the small action buttons (`py-1`) are probably under 44px high. Check on a phone.

---

## Recommended order

1. **Fix first (#1, #2):** pre-explain the delete rule and show per-field errors.
2. **Next (#3, #4, #5):** mobile access to hidden data, the deleted-employee Add History case, and status clarity.
3. **Then (#6–#9):** date entry, salary input, current-job marker and row action menu.
4. **Polish (#10–#13).**

## Suggested next step

Run a quick hands-on pass with 3–5 HR staff on these tasks: *add an employee*, *record a promotion*, *remove an employee who left*, *find someone by name on a phone*. Task 3 should expose finding #1 immediately.

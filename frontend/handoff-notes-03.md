# Sprint 4 Hi-fi Mockups and Handoff Notes

Hope, Inc. ERP · Group-5-SoftEng · based on `main` at `f92c5c7`

**Scope:** (1) sales entry and line items, (2) payment and balance screens, (3) the seven reports and the audit viewer.

The mockups are text layouts with exact styles, drawn from the front-end code. All names and figures in them are sample data. The screens were read, not run in a browser. "Gaps" are differences or missing pieces to fix; they are not built.

## Shared visual spec

| Token | Value | Used for |
|---|---|---|
| `fire` / `fire-light` | `#ea5c1f` / `#ed9555` | Primary button / hover and focus ring |
| `dark` / `dark-grey` | `#212431` / `#4f5d75` | Text / secondary text |
| `light-grey` | `#d6d7d7` | Borders, table rules |
| `white` / `paper` / `cream` | `#f5f5f5` / `#f0ece9` / `#e7e1d7` | Page / card / highlight |
| Input fill | `#e0d3ca` | Pill inputs in Sales dialogs |

- **Type:** Avenir Next (300, 400, 500, 700); root size 90%. Page titles are `text-5xl` bold.
- **Surfaces:** cards are `rounded-xl bg-paper shadow-lg`; dialogs are `rounded-xl` over a `dark/60` backdrop.
- **Shared components:** `Card`, `Badge`, `Stamp`, `ErrorBanner`, `EmptyState`, `ConfirmDialog`, `Toast`.
- **Legend:** `[Button]` secondary, `[[Button]]` primary, `( input )` field, `v` drop-down.

---

## 1. Sales entry and line items

Files: `pages/SalesPage.tsx`; `components/SalesTable`, `SaleDialog`, `SaleDetailsDialog`, `SaleLinesTable`, `AddLineForm`.

### 1.1 Sales list (`/sales`)

```
Sales
Sale headers and their product lines.
View balances

                                   ( Q Search sales... )  [[+ New sale]]
+------------------------------------------------------------------------+
| Trans no  Sales date  Customer     Salesperson  Lines    Total         |
| TR000125  2026-12-11  Sample (C01) Cruz, Ana        2  $976.50 [Details]|
| TR000124  2026-12-10  Sample (C02) Reyes, Ben       1  $120.00 [Details]|
|                                                       [1 unpriced]     |
+------------------------------------------------------------------------+
                              pagination, 20 per page
```

Admin and Superadmin also see a **Stamp** column.

### 1.2 New sale, step 1 of 2 (`max-w-lg`)

```
+--------------------------------------------------+
| New sale                                         |
| Step 1 of 2 · Header. Product lines are added next.|
|--------------------------------------------------|
| Transaction no.   ( lock  TR000125 )   read-only |
| Sales date        ( 2026-12-11 )                 |
| Customer          ( Choose a customer        v ) |
| Salesperson       ( Choose a salesperson     v ) |
| [ Set by the system on save: Stamp CREATED ... ] |
|--------------------------------------------------|
|                  [Cancel] [[Save & add lines]]   |
+--------------------------------------------------+
```

### 1.3 Sale details and line items, step 2 (`max-w-4xl`, scrolls)

```
+----------------------------------------------------------------------+
| Sale TR000125                                                        |
| Sales date        Customer              Salesperson                  |
| 2026-12-11        Sample Co. (C0001)    Cruz, Ana (00001)            |
|----------------------------------------------------------------------|
| Product             Qty      Unit price      Line total              |
| Item A (AA0001)    2 pc       $450.00          $900.00 [Edit][Delete]|
|                           since 2026-01-01                           |
| Item B (BB0001)    3 pc        $25.50           $76.50 [Edit][Delete]|
| Sale total · 2 lines                           $976.50               |
|                                                                      |
| + Add a product ---------------------------------------------------+ |
| | Product ( Choose a product       v )   Quantity (pc) (       0 ) | |
| | Unit price $X (in force on date) · Line total · New sale total   | |
| | [[Add line]]                                                    | |
| +-----------------------------------------------------------------+ |
|  (Payments section, see 2.1)                                         |
|----------------------------------------------------------------------|
| Sale header: [CREATED] user                                  [Close] |
+----------------------------------------------------------------------+
```

**Inline quantity edit:** the row turns `cream` and shows `( 2 ) pc [Save] [Cancel]`, with any error below.

**Delete line:** a confirm dialog, "Delete Item B from this sale?", shows the quantity and the new total. The action is permanent.

### 1.4 Handoff notes

**Rules**
- The transaction number comes from the server.
- The sales date defaults to today and cannot be in the future.
- Only active customers are listed. Salespeople are those employed on the sales date; changing the date reloads the list.
- Unit price is never typed. It is the price in force on the sales date.
- One line per product. Used or unpriced products are disabled in the picker, with the reason.
- Quantity: more than 0, up to 8 digits and 2 decimals.
- Totals come from the server. The add-line preview is the only browser calculation shown before saving, apart from the total in the delete confirmation.

**Rights**

| Action | Needs |
|---|---|
| New sale | `SALE_ADD` |
| Open Details | any `SALE_DETAIL_*` |
| Add / edit / delete line | `SALE_DETAIL_ADD` / `_EDIT` / `_DELETE` |

**States**

| State | Display |
|---|---|
| Loading | "Loading sales..." / "Loading lines..." |
| No sales | "No sales yet", with "Record the first sale" if allowed |
| No search match | "No sales match your search", with "Clear search" |
| No lines | "No lines yet. Add the first product below." |
| Unpriced lines | "No price" in the row, excluded from total, yellow notice |
| Save refused | Dialog stays open; field errors under fields |
| Line removed by someone else | List reloads |

**Gaps**
- The screens have no way to edit or delete a sale header.
- `SalesDetailPage`, `SalesHeaderCard`, `LineItemsTable` and `LineItemFormModal` are not routed. Do not build on them; confirm, then remove.

---

## 2. Payment and balance screens

Files: `components/SalePayments.tsx`, `pages/BalancesPage.tsx`, `lib/balanceApi.ts`.

### 2.1 Payments (inside Sale details)

```
+ Payments  [Partly paid] ------------------------------------------+
|  Sale total          Paid so far          Balance due             |
|  $976.50             $500.00              $476.50                 |
|                                                                   |
|  Receipt no     Date          Amount                              |
|  OR000001       2026-12-11    $500.00                             |
|-------------------------------------------------------------------|
|  Record a payment                                                 |
|  Payment date ( 2026-12-11 )   Amount (        ) [Pay full balance]|
|  Up to the balance due of $476.50. A receipt number is given ...  |
|  [[Record payment]]                                               |
+-------------------------------------------------------------------+
```

| Condition | Badge | Variant |
|---|---|---|
| Nothing paid | Unpaid | danger |
| Part paid | Partly paid | info |
| Balance zero | Paid in full | success |
| Balance below zero | Overpaid (label becomes "Overpaid by") | warning |
| Total is zero | no badge | |

### 2.2 Balances by transaction (`/sales/balances`)

```
Balances
What each sale and each customer still owes.
<- Back to Sales

[[By transaction]] [By customer]
Search ( Transaction, date or customer )   Status ( All v )

[ SALES TOTAL  ]   [ PAID       ]   [ BALANCE DUE ]
[ $1,096.50    ]   [ $500.00    ]   [ $596.50     ]

Transaction  Date        Customer         Total     Paid  Balance  Status
TR000125     2026-12-11  Sample (C0001)  $976.50  $500.00  $476.50  Partial
TR000124     2026-12-10  Other (C0002)   $120.00    $0.00  $120.00  Unpaid

Showing 1–2 of 2                          [Previous] Page 1 of 1 [Next]
```

Status filter: All, Still owing, Unpaid, Partial, Paid, Overpaid, No charge.

### 2.3 Balances by customer

```
[By transaction] [[By customer]]
Search ( Customer number or name )   Show ( All v )
[ totals cards as above ]

Customer          Sales     Total      Paid    Balance
Sample (C0001)        1    $976.50   $500.00   $476.50   View sales
Other (C0002)         1    $120.00     $0.00   $120.00   View sales
```

Show filter: All, Owing, Settled, No sales. **View sales** opens the transaction tab for that customer, with a removable `[Customer C0001 x]` chip.

### 2.4 Handoff notes

**Rules**
- Part payments are allowed; paying more than the balance is not.
- Payment date is required and cannot be in the future.
- Amount: more than 0, up to 8 digits and 2 decimals.
- Receipt numbers (`OR000001`) come from the server. Recorded payments cannot be edited or deleted from the UI.
- The form shows only with `SALE_EDIT` and a balance above zero.
- Viewing payments needs Sale Detail access. Balances needs any one Sales right.
- Totals cards cover all matching rows, not only the current page.
- Removing lines after payment can leave a sale overpaid.

**API**

| Route | Purpose |
|---|---|
| `GET`, `POST /api/sales/:transNo/payments` | List and record |
| `GET /api/balances/transactions` | `search, status, custNo, page, pageSize` |
| `GET /api/balances/customers` | `search, filter, page, pageSize` |

**Gaps**

| Gap | Suggested fix |
|---|---|
| "Partly paid / Paid in full" vs "Partial / Paid" | Use one set of labels |
| Balance status is plain text | Use the `Badge` variants from 2.1 |
| Empty result is only "No rows match." | Use `EmptyState` with a clear-filters button |
| A balance row cannot open its sale | Make the transaction number open Sale details |
| Balances has no demo data | Add a demo branch to `balanceApi` |
| `lib/payments.ts`, `paymentService.ts`, `PaymentFilters`, `PaymentSummaryCards` target routes that do not exist | Confirm unused, then remove |

---

## 3. Reports and audit viewer

Files: `pages/ReportsPage.tsx`, `components/reports/*`, `lib/reportConfig.ts`, `pages/AuditLogPage.tsx`, `components/AuditDetail.tsx`.

### 3.1 Report screen (`/reports`)

```
Reports

Master list              +--------------------------------------------------+
[[Product Master List]]  | From (      ) To (      ) Top N (10)             |
Employees                |                       [[Print / Save as PDF]]    |
[Active Employees     ]  |                                                  |
[All Employees        ]  | Top Customers                                    |
[Employee Job History ]  | 2026-01-01 to 2026-12-11, Top 10                 |
Sales ranking            | 2 rows, generated <date and time>                |
[Top Customers        ]  | ================================ (fire rule)     |
[Top Products         ]  | Rank  Customer no.  Customer  Sales  Sales total |
[Top Sales      (lock)]  |    1  C0001         Sample        1      ₱976.50 |
                         +--------------------------------------------------+
```

The layout is a 16rem report list and a report card; they stack below the `lg` breakpoint. The filter row changes with the selected report.

### 3.2 The seven reports

| Report | Right | Filters | Columns | Print |
|---|---|---|---|---|
| Product Master List | `REPORT_PRODUCT_MASTER_LIST` | Status: Active (default), Inactive, All | Product code, Description, Unit, Status, Current price, Price since | Portrait |
| Active Employees | `REPORT_ACTIVE_EMPLOYEES` | None | Emp no., Last name, First name, Gender, Birth date, Hire date, Job, Department | Landscape |
| All Employees | `REPORT_ALL_EMPLOYEES` | None | As above, plus Separation date and Status after Hire date | Landscape |
| Employee Job History | `REPORT_EMPLOYEE_JOB_HISTORY` | Employee no., Department code, Job code | Emp no., Employee, Job, Department, From, Until, Status, Salary (only if permitted) | Landscape |
| Top Customers | `REPORT_TOP_CUSTOMERS` | From, To, Top N | Rank, Customer no., Customer, Sales, Sales total | Portrait |
| Top Products | `REPORT_TOP_PRODUCTS` | From, To, Top N | Rank, Product code, Description, Sales, Quantity sold, Sales amount | Portrait |
| Top Sales | `REPORT_TOP_SALES` | From, To, Top N | Rank, Transaction, Date, Customer, Salesperson, Sales total | Landscape |

**Filter behavior**
- Top reports default to 1 January of this year through today, Top 10. Both dates are required and Top N is 1–100.
- Job history applies the employee number at 5 characters and codes at 2 or more.
- Reports refresh as filters change; there is no Apply button.

**Print / Save as PDF**
- Calls `window.print()`; the user picks a printer or "Save as PDF". Disabled until a report loads.
- Only `.print-area` prints, with 12mm margins. Navigation, filters and buttons are hidden.
- Table headers repeat on each page and rows avoid splitting.

**Access and states**
- Each report has its own right. Admin role alone opens none; Superadmin opens all.
- Locked reports stay listed, dimmed, with a lock icon and a tooltip naming the right.
- No access: "No report access yet". No data: "No rows match". Truncated: asks the user to narrow filters.

### 3.3 Audit viewer (`/audit-log`)

```
Audit Log
+------------------------------------------------------------------------+
| User email (     )  Action ( All v )  Table ( product )  Record key (  )|
| From (      )  To (      )  Rows ( 100 v )  [[Apply filters]]  Clear   |
|                                                                        |
| 2 entries, oldest first                                                |
| When              User             Action   Table     Record           |
| <date and time>   admin@sample.com  ADD     product   AA0001   Details |
| <date and time>   admin@sample.com  EDIT    product   AA0001      Hide |
|   +------------------------------------------------------- (cream) --+ |
|   | Field          Before            After                         | |
|   | description    Item A            Item A (new)      <- bold     | |
|   | unit           pc                pc                            | |
|   +----------------------------------------------------------------+ |
+------------------------------------------------------------------------+
```

- Superadmin only (and the offline demo account). Read only.
- Actions: ADD, EDIT, DELETE, RESTORE. Rows: 100, 500 or 1000.
- Filters apply on **Apply filters**. An end date before the start date disables it.
- One entry expands at a time. Changed fields are bold.
- Empty: "No entries match". At the row limit, a note warns that newer entries may be hidden.

### 3.4 Gaps

| Priority | Gap | Suggested fix |
|---|---|---|
| High | `GET /api/audit-log` is not built, so only demo mode has data | Add a Superadmin-only route over `report_audit_log()` |
| High | `report_audit_log()` does not return `old_values` / `new_values`, so Before/After would be empty | Return both columns; review for sensitive fields first |
| High | Reports show **₱**, while Sales and Balances show **$** for the same money | Agree on one currency and share one formatter |
| Medium | Audit log is oldest first with a row cap, so recent activity can be hidden | Sort newest first or add paging |
| Medium | Changed audit fields are marked by bold only | Add a "Changed" label or row tint |
| Low | All Employees returns Active / Upcoming / Separated counts that are not shown | Show them under the report title |

---

## Acceptance checklist

- [ ] Create a sale, then add, edit and delete lines; totals match the server.
- [ ] An older sales date uses the price in force on that date.
- [ ] Record a part payment and a full payment; an overpayment is refused.
- [ ] Balances totals agree with the sale's payment summary.
- [ ] Run all seven reports with and without their rights.
- [ ] Print one portrait and one landscape report spanning several pages.
- [ ] A non-Superadmin cannot reach the audit log, in the UI or the API.
- [ ] Check keyboard focus, dialog Escape behavior and a phone-width layout.

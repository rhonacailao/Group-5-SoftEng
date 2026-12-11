# Final UI Consistency and Usability Pass

Hope, Inc. ERP · Group-5-SoftEng · `main` at `6f7d753`

## Result

**Not ready to sign off.** The main data screens share good patterns, but several visible controls do nothing and some screens show mock data as if it were real.

**Method:** code review of the front end, plus build, lint and contrast calculations. The app was not run in a browser and no users were tested. No code was changed.

| Check | Result |
|---|---|
| `npm run build` | Passes |
| `npm run lint` | 2 errors, including one in the unrouted `SalesDetailPage` |
| Browser, device and screen-reader testing | Not done |

## 1. Fix before release

| ID | Screen | Finding | Fix |
|---|---|---|---|
| H1 | User Management | **Add user** and **Edit** have no click handler | Build them or remove the buttons |
| H2 | System Settings | Switches only change local state; nothing is saved, including "Maintenance mode" and "Audit log" | Hide the page, or disable the switches and label it "Not available yet" |
| H3 | Dashboard | Statistics and deliverables are hard-coded | Connect real data, or label as sample data |
| H4 | Notifications | Hard-coded items that look like real alerts | Remove the bell until there is a source |
| H5 | Audit Log | No `/api/audit-log` route in the back end, so real accounts cannot load entries | Add the Superadmin-only route and return before/after values |
| H6 | Money | `$` in Sales, Balances, Dashboard and job history; `₱` in Reports | Choose one currency and use one shared formatter |
| H7 | Layout, phones | The sidebar starts 256px wide and does not collapse by screen size; main padding is fixed at `p-10` | Use a drawer or auto-collapse on small screens, and `p-4 md:p-10` |

## 2. Consistency

| ID | Area | Now | Standard to adopt |
|---|---|---|---|
| C1 | Page titles | User Management and System Settings use `text-3xl` and extra `p-8` | `text-5xl font-bold leading-none`, no extra padding |
| C2 | Primary buttons | Mostly `rounded-md`; Reports and Audit use `rounded-full` | One shared `Button` (primary, secondary) |
| C3 | Inputs | Pill with `#e0d3ca` in forms; white `rounded-md` in filters | Name the color as a token; define "form" and "filter" styles once |
| C4 | Tabs | Products uses `StatusTabs`; Sales and Balances build their own | Reuse one tabs component |
| C5 | Loading text | Both `...` and `…`; some say what is loading, some do not | "Loading sales…" pattern everywhere |
| C6 | Errors | User Management uses its own red paragraph | `ErrorBanner` with retry |
| C7 | Confirmations | Role change uses `window.confirm` | `ConfirmDialog` |
| C8 | Empty states | Balances and User Management lack `EmptyState` (User Management shows a bare table) | `EmptyState` with a next step |
| C9 | Success messages | Sale delete and restore give no message; User Management uses a banner | Toast after each successful change |
| C10 | Dates | `YYYY-MM-DD` in tables; browser locale in Reports and Audit | One date and date-time formatter |
| C11 | Payment status | "Partly paid / Paid in full" vs "Partial / Paid" | One set of labels and badge colors |

## 3. Usability

| ID | Screen | Finding | Fix |
|---|---|---|---|
| U1 | User Management | **Block** acts at once, with no confirmation | Confirm before blocking |
| U2 | User Management | Requests only the first 100 users, with no paging or search | Add both |
| U3 | Balances | A transaction cannot be opened from its row | Link the number to Sale details |
| U4 | Audit Log | Oldest first with a row cap, so new entries can be hidden | Newest first, or paging |
| U5 | Settings | The sidebar and account menu lead to a placeholder page | Hide the links until it exists |

## 4. Accessibility

Contrast ratios are calculated from the theme colors. The usual minimum for normal-size text is 4.5:1.

| Pair | Ratio | Where |
|---|---|---|
| White on `fire` | 3.18 | Primary buttons, active navigation |
| White on `fire-light` | 2.13 | Button hover |
| `fire` on `paper` | 2.96 | Orange text and icons on cards |
| `dark-grey` on input fill | 4.55 | Passes |

- Darken the button orange until white text reaches 4.5:1, and darken on hover instead of lightening.
- Test arrow-key behavior on every `role="tablist"`.
- Check focus return and Escape on stacked dialogs.
- Check small row buttons (`py-1`) for comfortable touch size.

## 5. Cleanup

- Confirm these are unused, then delete: `SalesDetailPage`, `SalesHeaderCard`, `LineItemsTable`, `LineItemFormModal`, `PaymentFilters`, `PaymentSummaryCards`, `lib/payments.ts`, `lib/paymentService.ts`.
- Compress `group.jpg` and `techstore.jpg` (about 2.5 MB each).
- Update `frontend/handoff-notes-03.md`: sales can now be soft-deleted and restored, so its "no way to edit or delete a sale header" note is only true for editing.

## 6. Suggested order

1. H1–H4: remove or label anything that does not work.
2. H5 and H6: audit route and currency.
3. H7 and the button contrast.
4. C1–C11, starting with shared button, tabs and formatters.
5. U1–U5 and cleanup.

## Sign-off checklist

- [ ] Every visible button and switch does something.
- [ ] No mock data appears without a label.
- [ ] One currency and date format throughout.
- [ ] User, Admin and Superadmin walkthroughs completed.
- [ ] Checked at 375px, 768px and 1280px.
- [ ] Keyboard-only pass of sale entry and payment.
- [ ] Build and lint pass.

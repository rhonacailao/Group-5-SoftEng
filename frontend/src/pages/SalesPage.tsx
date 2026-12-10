import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/authStore";
import { api, errorMessage } from "../lib/api";
import ErrorBanner from "../components/ErrorBanner";
import SaleDetailsDialog from "../components/SaleDetailsDialog";
import SaleDialog from "../components/SaleDialog";
import SalesPagination from "../components/SalesPagination";
import SalesTable from "../components/SalesTable";
import ToastRegion from "../components/Toast";
import { useToasts } from "../lib/useToasts";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import {
  DEMO_USER_ID,
  saveMessage,
  today,
  type MenuResponse,
} from "../lib/products";
import { DEMO_SALE_RIGHTS } from "../lib/demoSales";
import { saleApi } from "../lib/saleApi";
import {
  fieldErrors,
  RIGHTS,
  SALES_PAGE_SIZE,
  type ApiSale,
  type CustomerOption,
  type SaleListResponse,
  type SalespersonOption,
  type SaleValues,
} from "../lib/sales";
import type { ApiStamp } from "../lib/products";

// The New sale form (step 1) with what it needs to open: the next number and both drop-downs.
type FormState = {
import { api, ApiError, errorMessage } from "../lib/api";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import Card from "../components/Card";
import Badge from "../components/Badge";
import Stamp from "../components/Stamp";
import SaleDetailsDialog from "../components/SaleDetailsDialog";
import SaleDialog, {
  type CustomerOption,
  type SalespersonOption,
  type SaleValues,
} from "../components/SaleDialog";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { money, today } from "../lib/products";
import type { ApiStamp } from "../lib/products";
import {
  DEMO_SALE_RIGHTS,
  demoCreate,
  demoCustomers,
  demoList,
  demoNextNumber,
  demoSalespeople,
} from "../lib/demoSales";

// One row as the back end sends it (GET /api/sales).
type ApiSale = {
  transNo: string;
  salesDate: string;
  customer: { custNo: string; custName: string } | null;
  salesperson: { empNo: string; lastName: string; firstName: string } | null;
  lineCount: number;
  total: number;
  unpricedLines: number;
  stamp?: ApiStamp;
};

type ListResponse = {
  ok: true;
  sales: ApiSale[];
  total: number;
  page: number;
  pageSize: number;
};

type MenuResponse = { ok: true; tiles: { code: string; rights: string[] }[] };

type DialogState = {
  transNo: string;
  customers: CustomerOption[];
  salespeople: SalespersonOption[];
} | null;

// The Sale details dialog (step 2, or "Details" on a row)
type DetailsState = {
  transNo: string;
  justCreated: boolean;
  headerStamp?: ApiStamp;
} | null;
const PAGE_SIZE = 20;
const DEMO_USER_ID = 0; // the offline demo account has no server session (see authStore.ts)

const actionButton =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";

// First error the server found, field messages first (e.g. "Customer is required.")
const saveMessage = (err: unknown) => {
  if (err instanceof ApiError && err.errors) {
    const first = Object.values(err.errors)[0];
    if (first) return first;
  }
  return errorMessage(err);
};

function SalesPage() {
  const user = useAuthStore((s) => s.user);
  const isDemo = user?.id === DEMO_USER_ID;
  const seesStamps = user?.role === "admin" || user?.role === "superadmin";
  const { toasts, notify } = useToasts();

  // The demo account has no server, so it runs against the sample sales in lib/demoSales.ts.
  // Both paths return a promise and throw the same ApiError, so the code below is the same for both.
  const run = <T,>(demo: () => T, live: () => Promise<T>): Promise<T> =>
    isDemo ? new Promise<T>((resolve) => resolve(demo())) : live();

  // What this person may do comes from the Rights dialog, through GET /api/menu.
  // The server checks every request again, so hiding a button is only a convenience.
  const [rights, setRights] = useState<string[]>([]);
  const canAdd = rights.includes(RIGHTS.add);
  // Any of the four Sale Detail rights opens the lines; the dialog then offers only what is allowed
  const canOpen = rights.some((r) => r.startsWith("SALE_DETAIL_"));
  const [details, setDetails] = useState<DetailsState>(null);

  const [data, setData] = useState<SaleListResponse | null>(null);
  const canAdd = rights.includes("SALE_ADD");
  // Any of the four Sale Detail rights opens the lines; the dialog then offers only what is allowed
  const canOpen = rights.some((r) => r.startsWith("SALE_DETAIL_"));
  const [openSale, setOpenSale] = useState<string | null>(null);

  const [data, setData] = useState<ListResponse | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  // Three kinds of error, so a reload can never wipe out why an action was refused:
  //   rightsError = the rights lookup failed (stays)
  //   actionError = opening the New sale form failed (stays until dismissed or the next action)
  //   actionError = opening the New Sale form failed (stays until dismissed or the next action)
  //   listError   = the list could not be loaded (clears the next time a load works)
  const [rightsError, setRightsError] = useState<ErrorInfo | null>(null);
  const [actionError, setActionError] = useState<ErrorInfo | null>(null);
  const [listError, setListError] = useState<ErrorInfo | null>(null);

  const [form, setForm] = useState<FormState>(null);
  const [formError, setFormError] = useState("");
  const [formFields, setFormFields] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState("");
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const peopleRequest = useRef(0); // only the newest salesperson request may update the list

  // Rights, once
  useEffect(() => {
    const load: Promise<string[]> = isDemo
      ? Promise.resolve(DEMO_SALE_RIGHTS)
      : api<MenuResponse>("/api/menu").then(
          (menu) => menu.tiles.find((t) => t.code === "SALES")?.rights ?? [],
        );
    load.then(setRights).catch((err) => setRightsError(describeError(err)));
    run(
      () => DEMO_SALE_RIGHTS,
      () =>
        api<MenuResponse>("/api/menu").then(
          (menu) => menu.tiles.find((t) => t.code === "SALES")?.rights ?? [],
        ),
    )
      .then(setRights)
      .catch((err) => setRightsError(describeError(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo]);

  // The list: asks the server again whenever the search, the page or reloadKey changes.
  // Typing in the search box waits a moment so we do not send a request for every key.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(
      () => {
        saleApi
          .list(isDemo, { search: query, page, pageSize: SALES_PAGE_SIZE })
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (query.trim()) params.set("search", query.trim());
    const timer = setTimeout(
      () => {
        run<ListResponse>(
          () => demoList({ query, page, pageSize: PAGE_SIZE }),
          () => api<ListResponse>(`/api/sales?${params}`),
        )
          .then((res) => {
            if (stale) return;
            setData(res);
            setListError(null);
          })
          .catch((err) => {
            if (!stale) setListError(describeError(err));
          });
      },
      query ? 300 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, query, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // ---------- New sale (header only) ----------
  // Opening the form asks for the next number and both drop-downs together.
  const openAdd = async () => {
    if (opening) return;
    setOpening(true);
    setActionError(null);
    try {
      const [next, customers, people] = await Promise.all([
        saleApi.nextNumber(isDemo),
        saleApi.customers(isDemo),
        saleApi.salespeople(isDemo, today()),
      ]);
      setFormError("");
      setFormFields({});
      setForm({
      const day = today();
      const [next, customers, people] = await Promise.all([
        run(demoNextNumber, () =>
          api<{ ok: true; transNo: string }>("/api/sales/next-number"),
        ),
        run(demoCustomers, () =>
          api<{ ok: true; customers: CustomerOption[] }>("/api/sales/customers"),
        ),
        run(
          () => demoSalespeople(day),
          () =>
            api<{ ok: true; salespeople: SalespersonOption[] }>(
              `/api/sales/salespeople?date=${day}`,
            ),
        ),
      ]);
      setDialogError("");
      setDialog({
        transNo: next.transNo,
        customers: customers.customers,
        salespeople: people.salespeople,
      });
    } catch (err) {
      setActionError(describeError(err));
    } finally {
      setOpening(false);
    }
  };

  // The salesperson list depends on the sales date: people who left, or were not hired yet, drop out.
  const loadPeople = async (date: string) => {
    const mine = ++peopleRequest.current;
    setLoadingPeople(true);
    try {
      const res = await saleApi.salespeople(isDemo, date);
      if (mine !== peopleRequest.current) return; // a newer date was picked meanwhile
      setForm((f) => (f ? { ...f, salespeople: res.salespeople } : f));
      setFormError("");
    } catch (err) {
      if (mine === peopleRequest.current) setFormError(saveMessage(err));
      const res = await run(
        () => demoSalespeople(date),
        () =>
          api<{ ok: true; salespeople: SalespersonOption[] }>(
            `/api/sales/salespeople?date=${encodeURIComponent(date)}`,
          ),
      );
      if (mine !== peopleRequest.current) return; // a newer date was picked meanwhile
      setDialog((d) => (d ? { ...d, salespeople: res.salespeople } : d));
      setDialogError("");
    } catch (err) {
      if (mine === peopleRequest.current) setDialogError(saveMessage(err));
    } finally {
      if (mine === peopleRequest.current) setLoadingPeople(false);
    }
  };

  // Saves the header, then goes straight to step 2: the lines of the new sale
  const save = async (values: SaleValues) => {
    if (!form || saving) return;
    setSaving(true);
    setFormError("");
    setFormFields({});
    try {
      const res = await saleApi.create(isDemo, values);
      setForm(null);
  const save = async (values: SaleValues) => {
    if (!dialog || saving) return;
    setSaving(true);
    try {
      await run(
        () => demoCreate(values),
        () => api("/api/sales", { method: "POST", body: values }),
      );
      setDialog(null);
      setActionError(null);
      setQuery("");
      setPage(1); // a sale dated today is first; search its number to find an older one
      reload();
      if (canOpen) {
        setDetails({ transNo: res.sale.transNo, justCreated: true });
      } else {
        notify(`Sale ${res.sale.transNo} saved.`);
      }
    } catch (err) {
      // The form stays open so nothing typed is lost. Field messages show under their field.
      const fields = fieldErrors(err);
      setFormFields(fields);
      setFormError(Object.keys(fields).length > 0 ? "" : errorMessage(err));
    } catch (err) {
      setDialogError(saveMessage(err)); // the dialog stays open so nothing typed is lost
    } finally {
      setSaving(false);
    }
  };

  const total = data?.total ?? 0;
  const loading = data === null && !listError;
  const loadFailed = listError !== null && data === null;
  const rows = data?.sales ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const colCount = 6 + (seesStamps ? 1 : 0) + (canOpen ? 1 : 0);
  const loading = data === null && !listError;
  const loadFailed = listError !== null && data === null;
  const filtering = query.trim() !== "";

  return (
    <section aria-labelledby="sales-title" className="flex flex-col gap-6">
      <header>
        <h1 id="sales-title" className="text-5xl font-bold leading-none">
          Sales
        </h1>
        <p className="mt-2 text-dark-grey">
          Sale headers and their product lines.
        </p>
      </header>

      {isDemo && (
        <p role="status" className="text-xs italic">
          Demo
        </p>
      )}
      {/* Error state: each message says what failed and, where it helps, how to get out */}
      {rightsError && (
        <ErrorBanner title={rightsError.title} message={rightsError.message} />
      )}
      {actionError && (
        <ErrorBanner
          title={actionError.title}
          message={actionError.message}
          onDismiss={() => setActionError(null)}
        />
      )}
      {listError && data && (
        <ErrorBanner
          title={listError.title}
          message={listError.message}
          onRetry={reload}
        />
      )}

      {/*----------Toolbar: search, new sale----------*/}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="relative">
          <i
            className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dark-grey"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search sales..."
            aria-label="Search sales"
            className="w-64 rounded-full bg-[#e0d3ca] py-2 pl-9 pr-3 placeholder:text-dark-grey focus:outline-none focus:ring-2 focus:ring-fire-light"
          />
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={openAdd}
            disabled={opening}
            className="flex items-center gap-2 rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-60"
          >
            <i className="fa-solid fa-plus" aria-hidden="true" />
            New sale
          </button>
        )}
      </div>

      <SalesTable
        rows={data?.sales ?? []}
        loading={loading}
        loadError={loadFailed ? listError.message : null}
        onRetry={reload}
        search={query}
        onClearSearch={() => {
          setQuery("");
          setPage(1);
        }}
        canAdd={canAdd}
        onAdd={openAdd}
        canOpen={canOpen}
        seesStamps={seesStamps}
        onOpen={(s: ApiSale) =>
          setDetails({
            transNo: s.transNo,
            justCreated: false,
            headerStamp: s.stamp,
          })
        }
      />

      {total > 0 && (
        <SalesPagination
          page={page}
          pageSize={SALES_PAGE_SIZE}
          total={total}
          onPage={setPage}
        />
      )}

      {details && (
        <SaleDetailsDialog
          transNo={details.transNo}
          rights={rights}
          seesStamps={seesStamps}
          isDemo={isDemo}
          justCreated={details.justCreated}
          headerStamp={details.headerStamp}
          onChanged={reload}
          onClose={() => setDetails(null)}
        />
      )}

      {form && (
        <SaleDialog
          transNo={form.transNo}
          today={today()}
          customers={form.customers}
          salespeople={form.salespeople}
          loadingSalespeople={loadingPeople}
          onDateChange={loadPeople}
          fieldErrors={formFields}
          error={formError}
      {/*----------Table----------*/}
      <Card className="overflow-x-auto p-2">
        <table className="w-full min-w-[48rem] text-left">
          <caption className="sr-only">Sales</caption>
          <thead className="text-sm text-dark-grey">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Trans no
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Date
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Customer
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Salesperson
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Lines
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                Total
              </th>
              {seesStamps && (
                <th scope="col" className="px-4 py-3 font-semibold">
                  Stamp
                </th>
              )}
              {canOpen && (
                <th scope="col" className="px-4 py-3 font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr className="border-t border-light-grey">
                <td
                  colSpan={colCount}
                  className="px-4 py-8 text-center text-dark-grey"
                >
                  Loading sales...
                </td>
              </tr>
            )}
            {/* Error state, first load: the table itself explains and offers a retry */}
            {loadFailed && (
              <tr className="border-t border-light-grey">
                <td colSpan={colCount}>
                  <EmptyState
                    icon="fa-triangle-exclamation"
                    title="Couldn't load the sales"
                    action={
                      <button
                        type="button"
                        onClick={reload}
                        className={actionButton}
                      >
                        Try again
                      </button>
                    }
                  >
                    {listError.message}
                  </EmptyState>
                </td>
              </tr>
            )}
            {/* Empty state: two different reasons, two different messages */}
            {!loading && !loadFailed && rows.length === 0 && (
              <tr className="border-t border-light-grey">
                <td colSpan={colCount}>
                  {filtering ? (
                    <EmptyState
                      icon="fa-magnifying-glass"
                      title="No sales match your search"
                      action={
                        <button
                          type="button"
                          onClick={() => {
                            setQuery("");
                            setPage(1);
                          }}
                          className={actionButton}
                        >
                          Clear search
                        </button>
                      }
                    >
                      Try a transaction number, a date like 2010-07-10, or a
                      customer or salesperson name.
                    </EmptyState>
                  ) : (
                    <EmptyState
                      title="No sales yet"
                      action={
                        canAdd ? (
                          <button
                            type="button"
                            onClick={openAdd}
                            className={actionButton}
                          >
                            Record the first sale
                          </button>
                        ) : undefined
                      }
                    >
                      {canAdd
                        ? "Add a sale to get started."
                        : "There are no sales to show."}
                    </EmptyState>
                  )}
                </td>
              </tr>
            )}
            {rows.map((s) => (
              <tr key={s.transNo} className="border-t border-light-grey">
                <td className="px-4 py-3 font-semibold">{s.transNo}</td>
                <td className="px-4 py-3">{s.salesDate}</td>
                <td className="px-4 py-3">
                  {s.customer ? (
                    <>
                      {s.customer.custName}{" "}
                      <span className="text-sm text-dark-grey">
                        ({s.customer.custNo})
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  {s.salesperson
                    ? `${s.salesperson.lastName}, ${s.salesperson.firstName}`
                    : "—"}
                </td>
                <td className="px-4 py-3 text-right">{s.lineCount}</td>
                <td className="px-4 py-3 text-right">
                  {money(s.total)}
                  {s.unpricedLines > 0 && (
                    <>
                      {" "}
                      <Badge variant="danger">
                        {s.unpricedLines} unpriced
                      </Badge>
                    </>
                  )}
                </td>
                {seesStamps && (
                  <td className="px-4 py-3">
                    <Stamp value={s.stamp} />
                  </td>
                )}
                {canOpen && (
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setOpenSale(s.transNo)}
                      aria-label={`Open details of ${s.transNo}`}
                      className={actionButton}
                    >
                      Details
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/*----------Paging----------*/}
      {total > PAGE_SIZE && (
        <nav
          aria-label="Pagination"
          className="flex items-center justify-between px-2 text-sm text-dark-grey"
        >
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–
            {Math.min(total, page * PAGE_SIZE)} of {total}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={actionButton}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className={actionButton}
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </nav>
      )}

      {openSale && (
        <SaleDetailsDialog
          transNo={openSale}
          rights={rights}
          seesStamps={seesStamps}
          isDemo={isDemo}
          onChanged={reload}
          onClose={() => setOpenSale(null)}
        />
      )}

      {dialog && (
        <SaleDialog
          transNo={dialog.transNo}
          today={today()}
          customers={dialog.customers}
          salespeople={dialog.salespeople}
          loadingSalespeople={loadingPeople}
          onDateChange={loadPeople}
          error={dialogError}
          busy={saving}
          onSave={save}
          onClose={() => {
            peopleRequest.current += 1; // forget any salesperson request still on its way
            setLoadingPeople(false);
            setForm(null);
          }}
        />
      )}

      <ToastRegion toasts={toasts} />
            setDialog(null);
          }}
        />
      )}
    </section>
  );
}

export default SalesPage;

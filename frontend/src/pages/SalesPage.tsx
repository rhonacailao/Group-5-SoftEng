import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { api, errorMessage } from "../lib/api";
import ErrorBanner from "../components/ErrorBanner";
import ConfirmDialog from "../components/ConfirmDialog";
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
  type SaleTab,
  type SalespersonOption,
  type SaleValues,
} from "../lib/sales";
import type { ApiStamp } from "../lib/products";

// The New sale form (step 1) with what it needs to open: the next number and both drop-downs.
type FormState = {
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

function SalesPage() {
  const user = useAuthStore((s) => s.user);
  const isDemo = user?.id === DEMO_USER_ID;
  // Only a Superadmin sees the Stamp column (the offline demo shows it so the screen can be previewed)
  const seesStamps = isDemo || user?.role === "superadmin";
  const { toasts, notify } = useToasts();

  // What this person may do comes from the Rights dialog, through GET /api/menu.
  // The server checks every request again, so hiding a button is only a convenience.
  const [rights, setRights] = useState<string[]>([]);
  const canAdd = rights.includes(RIGHTS.add);
  const canDelete = rights.includes(RIGHTS.delete); // Delete right = delete AND restore (S4-DEV-07)
  // Any of the four Sale Detail rights opens the lines; the dialog then offers only what is allowed
  const canOpen = rights.some((r) => r.startsWith("SALE_DETAIL_"));
  const [details, setDetails] = useState<DetailsState>(null);

  const [data, setData] = useState<SaleListResponse | null>(null);
  const [tab, setTab] = useState<SaleTab>("active");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  // Three kinds of error, so a reload can never wipe out why an action was refused:
  //   rightsError = the rights lookup failed (stays)
  //   actionError = opening the New sale form failed (stays until dismissed or the next action)
  //   listError   = the list could not be loaded (clears the next time a load works)
  const [rightsError, setRightsError] = useState<ErrorInfo | null>(null);
  const [actionError, setActionError] = useState<ErrorInfo | null>(null);
  const [listError, setListError] = useState<ErrorInfo | null>(null);

  const [form, setForm] = useState<FormState>(null);
  const [formError, setFormError] = useState("");
  const [formFields, setFormFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const peopleRequest = useRef(0); // only the newest salesperson request may update the list
  // Confirm-delete state: the sale waiting for a yes, and what the server said when asked
  const [pendingDelete, setPendingDelete] = useState<ApiSale | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<ErrorInfo | null>(null);
  const [busyTransNo, setBusyTransNo] = useState<string | null>(null); // sale whose delete/restore is running

  // Rights, once
  useEffect(() => {
    const load: Promise<string[]> = isDemo
      ? Promise.resolve(DEMO_SALE_RIGHTS)
      : api<MenuResponse>("/api/menu").then(
          (menu) => menu.tiles.find((t) => t.code === "SALES")?.rights ?? [],
        );
    load.then(setRights).catch((err) => setRightsError(describeError(err)));
  }, [isDemo]);

  // The list: asks the server again whenever the search, the page or reloadKey changes.
  // Typing in the search box waits a moment so we do not send a request for every key.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(
      () => {
        saleApi
          .list(isDemo, { search: query, status: tab, page, pageSize: SALES_PAGE_SIZE })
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
  }, [isDemo, tab, query, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Users with the Delete right can open the Inactive and All tabs; everyone else sees Active only.
  const showTabs = canDelete;
  const counts = data?.counts;
  const tabs: { id: SaleTab; label: string }[] = [
    { id: "active", label: "Active" },
    { id: "inactive", label: "Inactive" },
    { id: "all", label: "All" },
  ];

  // ---------- soft delete and restore (S4-DEV-07) ----------
  // DELETE /api/sales/:transNo and PATCH /api/sales/:transNo/restore (both need SALE_DELETE).
  // After a row leaves the current tab, step back a page if that was the last row on it.
  const refreshAfterRowChange = () => {
    if (data && data.sales.length === 1 && page > 1 && tab !== "all") setPage(page - 1);
    else reload();
  };

  const askDelete = (s: ApiSale) => {
    setDeleteError(null);
    setActionError(null);
    setPendingDelete(s);
  };

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    const s = pendingDelete;
    setDeleting(true);
    setDeleteError(null);
    try {
      await saleApi.removeSale(isDemo, s.transNo);
      setPendingDelete(null);
      refreshAfterRowChange();
    } catch (err) {
      setDeleteError(describeError(err));
      reload(); // someone else may have changed it: show what is really there
    } finally {
      setDeleting(false);
    }
  };

  // Restore needs no confirmation: it undoes a delete and nothing is lost
  const restore = async (s: ApiSale) => {
    setBusyTransNo(s.transNo);
    setActionError(null);
    try {
      await saleApi.restoreSale(isDemo, s.transNo);
      refreshAfterRowChange();
    } catch (err) {
      setActionError(describeError(err));
      reload();
    } finally {
      setBusyTransNo(null);
    }
  };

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
      setActionError(null);
      setTab("active");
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
    } finally {
      setSaving(false);
    }
  };

  const total = data?.total ?? 0;
  const loading = data === null && !listError;
  const loadFailed = listError !== null && data === null;

  return (
    <section aria-labelledby="sales-title" className="flex flex-col gap-6">
      <header>
        <h1 id="sales-title" className="text-5xl font-bold leading-none">
          Sales
        </h1>
        <p className="mt-2 text-dark-grey">
          Sale headers and their product lines.
        </p>
        <Link
          to="/sales/balances"
          className="mt-2 inline-block text-sm font-semibold underline underline-offset-2 hover:no-underline"
        >
          View balances
        </Link>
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

      {/*----------Toolbar: status tabs, search, new sale----------*/}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {showTabs ? (
          <div role="tablist" aria-label="Sale status" className="flex gap-2">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setPage(1);
                }}
                className={`rounded-md px-4 py-1.5 text-sm font-semibold ${
                  tab === t.id
                    ? "bg-fire text-white shadow-lg"
                    : "border border-light-grey bg-white transition-colors duration-200 ease-in-out hover:bg-light-grey"
                }`}
              >
                {t.label}
                {counts ? ` (${counts[t.id]})` : ""}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}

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
        canDelete={canDelete}
        onDelete={askDelete}
        onRestore={restore}
        busyTransNo={busyTransNo}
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
          busy={saving}
          onSave={save}
          onClose={() => {
            peopleRequest.current += 1; // forget any salesperson request still on its way
            setLoadingPeople(false);
            setForm(null);
          }}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={`Delete sale ${pendingDelete.transNo}?`}
          confirmLabel="Delete sale"
          busyLabel="Deleting..."
          busy={deleting}
          error={deleteError}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        >
          Sale {pendingDelete.transNo} moves to the Inactive tab. Its lines
          and payments are kept, but nothing on it can be changed until it is
          restored. You can restore it later from the Inactive tab.
        </ConfirmDialog>
      )}

      <ToastRegion toasts={toasts} />
    </section>
  );
}

export default SalesPage;

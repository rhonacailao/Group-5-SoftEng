import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/api";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { money, saveMessage, type ApiStamp } from "../lib/products";
import { saleApi } from "../lib/saleApi";
import {
  personName,
  round2,
  type ApiSale,
  type ProductOption,
  type SaleLine,
} from "../lib/sales";
import AddLineForm, { type AddLineHandle } from "./AddLineForm";
import ConfirmDialog from "./ConfirmDialog";
import ErrorBanner from "./ErrorBanner";
import SaleLinesTable from "./SaleLinesTable";
import SalePayments from "./SalePayments";
import Stamp from "./Stamp";
import ToastRegion from "./Toast";
import { useToasts } from "../lib/useToasts";

type Props = {
  transNo: string;
  /** Rights from GET /api/menu (tile SALES). The server checks every request again. */
  rights: string[];
  /** Admins and superadmins see who changed each line */
  seesStamps: boolean;
  /** The offline demo account has no server: it uses the in-memory sample sales */
  isDemo: boolean;
  /** Right after step 1 (New sale): says the header was saved and moves focus to the Product drop-down */
  justCreated?: boolean;
  /** Last action on the sale header, from the Sales list (Admin and Superadmin only) */
  headerStamp?: ApiStamp;
  /** Called after any change, so the Sales list can show the new line count and total */
  onChanged: () => void;
  onClose: () => void;
};

const byProduct = (a: SaleLine, b: SaleLine) =>
  a.prodCode.localeCompare(b.prodCode);

/**
 * Sale details: the lines of one sale. Add a product with a quantity, change a quantity, delete a line.
 * The unit price is never typed: it is the price in force on the SALES DATE (price history), looked up
 * by the server each time, so an old sale keeps its old price even after the product is repriced.
 * Every change answers with the new header, so the total is never added up in the browser.
 */
function SaleDetailsDialog({
  transNo,
  rights,
  seesStamps,
  isDemo,
  justCreated = false,
  headerStamp,
  onChanged,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const addRef = useRef<AddLineHandle>(null);
  const canAdd = rights.includes("SALE_DETAIL_ADD");
  const canEdit = rights.includes("SALE_DETAIL_EDIT");
  const canDelete = rights.includes("SALE_DETAIL_DELETE");
  const canRecordPayment = rights.includes("SALE_EDIT");
  const { toasts, notify } = useToasts();

  const [sale, setSale] = useState<ApiSale | null>(null);
  // S4-DEV-07: a soft-deleted sale is read-only until it is restored from the Sales list
  const deleted = sale?.status === "Inactive";
  const [lines, setLines] = useState<SaleLine[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Delete
  const [removing, setRemoving] = useState<SaleLine | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<ErrorInfo | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // Load the sale with its lines (and the product drop-down, only for people who may add)
  useEffect(() => {
    let stale = false;
    const load = async () => {
      try {
        const res = await saleApi.get(isDemo, transNo);
        const list = canAdd ? await saleApi.products(isDemo, transNo) : null;
        if (stale) return;
        setSale(res.sale);
        setLines(res.lines);
        if (list) setProducts(list.products);
        setLoadError(null);
      } catch (err) {
        if (!stale) setLoadError(describeError(err));
      }
    };
    load();
    return () => {
      stale = true;
    };
  }, [transNo, isDemo, canAdd, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  // Right after step 1: confirm the save and put the cursor in the Product drop-down
  const loaded = sale !== null;
  useEffect(() => {
    if (!loaded || !justCreated) return;
    notify(
      canAdd
        ? `Sale ${transNo} saved. Add its first product.`
        : `Sale ${transNo} saved.`,
    );
    addRef.current?.focus();
  }, [loaded, justCreated, canAdd, transNo, notify]);

  // Every change answers with the new header, so the totals never have to be added up in the browser
  const applyChange = (next: ApiSale) => {
    setSale(next);
    onChanged();
  };

  const addLine = async (prodCode: string, quantity: string) => {
    try {
      const res = await saleApi.addLine(isDemo, transNo, {
        prodCode,
        quantity,
      });
      setLines((all) => [...all, res.line].sort(byProduct));
      applyChange(res.sale);
      notify(
        `Line added · ${res.line.description} ${res.line.quantity} ${res.line.unit} · sale total ${money(res.sale.total)}`,
      );
      if (seesStamps) reload(); // the new line's stamp comes from the audit log
      return null;
    } catch (err) {
      return saveMessage(err);
    }
  };

  const saveQuantity = async (line: SaleLine, quantity: string) => {
    try {
      const res = await saleApi.updateLine(isDemo, transNo, line.prodCode, {
        quantity,
      });
      setLines((all) =>
        all.map((l) =>
          l.prodCode === line.prodCode ? { ...res.line, stamp: l.stamp } : l,
        ),
      );
      applyChange(res.sale);
      notify(
        `Quantity saved · ${res.line.description} ${res.line.quantity} ${res.line.unit} · total ${money(res.sale.total)}`,
      );
      if (seesStamps) reload();
      return null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        reload(); // someone else already removed it: show the real list
        return "This line was removed by someone else. The list has been reloaded.";
      }
      return saveMessage(err);
    }
  };

  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      const res = await saleApi.removeLine(isDemo, transNo, removing.prodCode);
      setLines((all) => all.filter((l) => l.prodCode !== removing.prodCode));
      applyChange(res.sale);
      notify(`Line deleted · sale total ${money(res.sale.total)}`);
      setRemoving(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Someone else already removed it: show the real list instead of an error
        setRemoving(null);
        reload();
      } else {
        setRemoveError(describeError(err));
      }
    } finally {
      setRemoveBusy(false);
    }
  };

  const unpriced = lines.filter((l) => l.unitPrice === null).length;

  return (
    <>
      <dialog
        ref={ref}
        onClose={onClose}
        aria-labelledby="sale-details-title"
        className="m-auto max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-0 text-dark shadow-lg backdrop:bg-dark/60"
      >
        <header className="border-b border-light-grey p-6">
          <h2 id="sale-details-title" className="text-2xl font-bold">
            Sale {transNo}
          </h2>
          {sale && (
            <dl className="mt-4 grid gap-4 rounded-xl bg-light-grey/50 p-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-dark-grey">Sales date</dt>
                <dd className="font-semibold">{sale.salesDate}</dd>
              </div>
              <div>
                <dt className="text-sm text-dark-grey">Customer</dt>
                <dd className="font-semibold">
                  {sale.customer ? (
                    <>
                      {sale.customer.custName}{" "}
                      <span className="text-sm font-normal text-dark-grey">
                        ({sale.customer.custNo})
                      </span>
                    </>
                  ) : (
                    "No customer"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-dark-grey">Salesperson</dt>
                <dd className="font-semibold">
                  {sale.salesperson ? (
                    <>
                      {personName(sale.salesperson)}{" "}
                      <span className="text-sm font-normal text-dark-grey">
                        ({sale.salesperson.empNo})
                      </span>
                    </>
                  ) : (
                    "No salesperson"
                  )}
                </dd>
              </div>
            </dl>
          )}
        </header>

        <div className="flex flex-col gap-4 p-6">
          {loadError && (
            <ErrorBanner
              title={loadError.title}
              message={loadError.message}
              onRetry={reload}
            />
          )}

          {deleted && (
            <p
              role="status"
              className="rounded-md border border-red-900 bg-red-100 p-3 text-sm text-red-900"
            >
              This sale was deleted. Its lines and payments are kept for
              history, but nothing on it can be changed. Restore it from the
              Inactive tab on the Sales list to change it again.
            </p>
          )}

          <SaleLinesTable
            sale={sale}
            lines={lines}
            loadFailed={loadError !== null}
            canAdd={canAdd && !deleted}
            canEdit={canEdit && !deleted}
            canDelete={canDelete && !deleted}
            seesStamps={seesStamps}
            onSaveQuantity={saveQuantity}
            onDelete={(line) => {
              setRemoveError(null);
              setRemoving(line);
            }}
          />

          {/* A product with no price on the sales date adds nothing to the total */}
          {sale && unpriced > 0 && (
            <p
              role="status"
              className="rounded-md border border-yellow-900 bg-yellow-200 p-3 text-sm text-yellow-900"
            >
              {unpriced} {unpriced === 1 ? "line has" : "lines have"} no price
              on {sale.salesDate} and {unpriced === 1 ? "is" : "are"} left out
              of the total. Add a price dated on or before that day in Products
              › Prices.
            </p>
          )}

          {canAdd && sale && !deleted && (
            <AddLineForm
              ref={addRef}
              products={products}
              usedCodes={new Set(lines.map((l) => l.prodCode))}
              salesDate={sale.salesDate}
              saleTotal={sale.total}
              onAdd={addLine}
            />
          )}

          {sale && (
            <SalePayments
              transNo={transNo}
              isDemo={isDemo}
              canRecord={canRecordPayment && !deleted}
              seesStamps={seesStamps}
              saleTotal={sale.total}
              onRecorded={notify}
            />
          )}
        </div>

        <footer className="flex items-center justify-between gap-4 border-t border-light-grey p-6">
          <div className="flex items-center gap-2 text-sm text-dark-grey">
            {seesStamps && headerStamp && (
              <>
                Sale header: <Stamp value={headerStamp} />
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-md border border-light-grey bg-white px-4 py-2 transition-colors duration-200 ease-in-out hover:bg-light-grey"
          >
            Close
          </button>
        </footer>

        {/* Inside the dialog: a modal covers everything outside it, toasts included */}
        <ToastRegion toasts={toasts} />
      </dialog>

      {removing && (
        <ConfirmDialog
          title={`Delete ${removing.description} from this sale?`}
          confirmLabel="Delete line"
          busyLabel="Deleting..."
          busy={removeBusy}
          error={removeError}
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        >
          The line ({removing.quantity} {removing.unit}) is deleted for good
          {sale &&
            ` and the sale total drops to ${money(
              round2(sale.total - (removing.lineTotal ?? 0)),
            )}`}
          . You can add the product again afterwards.
        </ConfirmDialog>
      )}
    </>
  );
}

export default SaleDetailsDialog;

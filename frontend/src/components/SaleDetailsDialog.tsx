import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "../lib/api";
import { describeError, type ErrorInfo } from "../lib/errorInfo";
import { money, type ApiStamp } from "../lib/products";
import {
  demoAddLine,
  demoGetSale,
  demoProducts,
  demoRemoveLine,
  demoUpdateLine,
} from "../lib/demoSales";
import ConfirmDialog from "./ConfirmDialog";
import ErrorBanner from "./ErrorBanner";
import Stamp from "./Stamp";

export type SaleSummary = {
  transNo: string;
  salesDate: string;
  customer: { custNo: string; custName: string } | null;
  salesperson: { empNo: string; lastName: string; firstName: string } | null;
  lineCount: number;
  total: number;
  unpricedLines: number;
};

type Line = {
  prodCode: string;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number | null; // null = the product has no price on the sales date
  priceDate: string | null; // when the price that was used took effect
  lineTotal: number | null;
  productDeleted: boolean;
  stamp?: ApiStamp;
};

type ProductOption = {
  prodCode: string;
  description: string;
  unit: string;
  unitPrice: number | null;
  priceDate: string | null;
};

type Props = {
  transNo: string;
  /** Rights from GET /api/menu (tile SALES). The server checks every request again. */
  rights: string[];
  /** Admins and superadmins see who changed each line */
  seesStamps: boolean;
  /** The offline demo account has no server: it uses the in-memory sample sales */
  isDemo: boolean;
  /** Called after any change, so the Sales list can show the new line count and total */
  onChanged: () => void;
  onClose: () => void;
};

const fieldMessage = (err: unknown) => {
  if (err instanceof ApiError && err.errors) {
    const first = Object.values(err.errors)[0];
    if (first) return first;
  }
  return errorMessage(err);
};

const buttonClass =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";
const inputClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";

// Quantity as typed. The server has the last word; this only keeps the preview from showing NaN.
const quantityNumber = (text: string) =>
  /^\d{1,8}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : null;

/**
 * Sale details: the lines of one sale. Add a product with a quantity, change a quantity, remove a line.
 * The unit price is never typed: it is the price in force on the SALES DATE (price history), looked up
 * by the server each time, so an old sale keeps its old price even after the product is repriced.
 */
function SaleDetailsDialog({
  transNo,
  rights,
  seesStamps,
  isDemo,
  onChanged,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const canAdd = rights.includes("SALE_DETAIL_ADD");
  const canEdit = rights.includes("SALE_DETAIL_EDIT");
  const canDelete = rights.includes("SALE_DETAIL_DELETE");

  const [sale, setSale] = useState<SaleSummary | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loadError, setLoadError] = useState<ErrorInfo | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Add form
  const [prodCode, setProdCode] = useState("");
  const [quantity, setQuantity] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  // Edit one quantity at a time
  const [editing, setEditing] = useState<string | null>(null);
  const [editQty, setEditQty] = useState("");
  const [saving, setSaving] = useState(false);
  const [rowError, setRowError] = useState("");

  // Delete
  const [removing, setRemoving] = useState<Line | null>(null);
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
        const res = isDemo
          ? demoGetSale(transNo)
          : await api<{ ok: true; sale: SaleSummary; lines: Line[] }>(
              `/api/sales/${transNo}`,
            );
        const list = canAdd
          ? isDemo
            ? demoProducts(transNo)
            : await api<{ ok: true; products: ProductOption[] }>(
                `/api/sales/${transNo}/products`,
              )
          : null;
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

  // Every change answers with the new header, so the totals never have to be added up in the browser
  const applyChange = (next: SaleSummary) => {
    setSale(next);
    onChanged();
  };

  const picked = products.find((p) => p.prodCode === prodCode);
  const qtyValue = quantityNumber(quantity);
  const previewTotal =
    picked?.unitPrice != null && qtyValue !== null
      ? Math.round((qtyValue * picked.unitPrice + Number.EPSILON) * 100) / 100
      : null;
  const usedCodes = new Set(lines.map((l) => l.prodCode));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;
    setAdding(true);
    setAddError("");
    try {
      const body = { prodCode, quantity };
      const res = isDemo
        ? demoAddLine(transNo, body)
        : await api<{ ok: true; line: Line; sale: SaleSummary }>(
            `/api/sales/${transNo}/lines`,
            { method: "POST", body },
          );
      setLines((all) =>
        [...all, res.line].sort((a, b) => a.prodCode.localeCompare(b.prodCode)),
      );
      applyChange(res.sale);
      setProdCode("");
      setQuantity("");
      if (seesStamps) reload(); // the new line's stamp comes from the audit log
    } catch (err) {
      setAddError(fieldMessage(err)); // the form keeps what was typed
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (l: Line) => {
    setEditing(l.prodCode);
    setEditQty(String(l.quantity));
    setRowError("");
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editing === null || saving) return;
    setSaving(true);
    setRowError("");
    try {
      const body = { quantity: editQty };
      const res = isDemo
        ? demoUpdateLine(transNo, editing, body)
        : await api<{ ok: true; line: Line; sale: SaleSummary }>(
            `/api/sales/${transNo}/lines/${editing}`,
            { method: "PATCH", body },
          );
      setLines((all) =>
        all.map((l) => (l.prodCode === editing ? { ...res.line, stamp: l.stamp } : l)),
      );
      applyChange(res.sale);
      setEditing(null);
      if (seesStamps) reload();
    } catch (err) {
      setRowError(fieldMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    setRemoveError(null);
    try {
      const res = isDemo
        ? demoRemoveLine(transNo, removing.prodCode)
        : await api<{ ok: true; sale: SaleSummary }>(
            `/api/sales/${transNo}/lines/${removing.prodCode}`,
            { method: "DELETE" },
          );
      setLines((all) => all.filter((l) => l.prodCode !== removing.prodCode));
      applyChange(res.sale);
      if (editing === removing.prodCode) setEditing(null);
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

  const showActions = canEdit || canDelete;
  const colCount = 4 + (showActions ? 1 : 0) + (seesStamps ? 1 : 0);

  return (
    <>
      <dialog
        ref={ref}
        onClose={onClose}
        aria-labelledby="sale-details-title"
        className="m-auto w-full max-w-4xl rounded-xl bg-white p-0 text-dark shadow-lg backdrop:bg-dark/60"
      >
        <header className="border-b border-light-grey p-6">
          <h2 id="sale-details-title" className="text-2xl font-bold">
            Sale {transNo}
          </h2>
          {sale && (
            <p className="mt-1 text-sm text-dark-grey">
              {sale.salesDate} ·{" "}
              {sale.customer
                ? `${sale.customer.custName} (${sale.customer.custNo})`
                : "No customer"}{" "}
              ·{" "}
              {sale.salesperson
                ? `${sale.salesperson.lastName}, ${sale.salesperson.firstName}`
                : "No salesperson"}
            </p>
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

          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">Lines of sale {transNo}</caption>
              <thead className="text-sm text-dark-grey">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Product
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Quantity
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Unit price
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">
                    Line total
                  </th>
                  {seesStamps && (
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Stamp
                    </th>
                  )}
                  {showActions && (
                    <th scope="col" className="px-3 py-2 font-semibold">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {!sale && !loadError && (
                  <tr className="border-t border-light-grey">
                    <td
                      colSpan={colCount}
                      className="px-3 py-6 text-center text-dark-grey"
                    >
                      Loading lines...
                    </td>
                  </tr>
                )}
                {sale && lines.length === 0 && (
                  <tr className="border-t border-light-grey">
                    <td
                      colSpan={colCount}
                      className="px-3 py-6 text-center text-dark-grey"
                    >
                      No lines yet.{canAdd ? " Add the first product below." : ""}
                    </td>
                  </tr>
                )}
                {lines.map((l) => (
                  <tr key={l.prodCode} className="border-t border-light-grey">
                    <td className="px-3 py-2">
                      {l.description}{" "}
                      <span className="text-sm text-dark-grey">
                        ({l.prodCode})
                      </span>
                      {l.productDeleted && (
                        <span className="ml-1 text-xs italic text-dark-grey">
                          deleted product
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {editing === l.prodCode ? (
                        <form
                          onSubmit={saveEdit}
                          className="flex items-center justify-end gap-2"
                        >
                          <input
                            aria-label={`Quantity of ${l.description}`}
                            inputMode="decimal"
                            autoFocus
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            className={`${inputClass} w-24 text-right`}
                          />
                          <button
                            type="submit"
                            disabled={saving}
                            className={buttonClass}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(null);
                              setRowError("");
                            }}
                            className={buttonClass}
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <>
                          {l.quantity} <span className="text-sm text-dark-grey">{l.unit}</span>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {l.unitPrice === null ? (
                        <span className="text-red-800">No price</span>
                      ) : (
                        <>
                          {money(l.unitPrice)}
                          {l.priceDate && (
                            <span className="block text-xs text-dark-grey">
                              since {l.priceDate}
                            </span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {l.lineTotal === null ? "—" : money(l.lineTotal)}
                    </td>
                    {seesStamps && (
                      <td className="px-3 py-2">
                        <Stamp value={l.stamp} />
                      </td>
                    )}
                    {showActions && (
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-2">
                          {canEdit && editing !== l.prodCode && (
                            <button
                              type="button"
                              onClick={() => startEdit(l)}
                              aria-label={`Edit quantity of ${l.description}`}
                              className={buttonClass}
                            >
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => {
                                setRemoveError(null);
                                setRemoving(l);
                              }}
                              aria-label={`Remove ${l.description}`}
                              className={buttonClass}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              {sale && (
                <tfoot>
                  <tr className="border-t-2 border-light-grey font-semibold">
                    <td className="px-3 py-3">
                      Total ({sale.lineCount} {sale.lineCount === 1 ? "line" : "lines"})
                    </td>
                    <td />
                    <td />
                    <td className="px-3 py-3 text-right">{money(sale.total)}</td>
                    {seesStamps && <td />}
                    {showActions && <td />}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {rowError && (
            <p role="alert" className="text-sm text-red-800">
              {rowError}
            </p>
          )}

          {/*----------Add a line----------*/}
          {canAdd && sale && (
            <form
              onSubmit={add}
              className="flex flex-col gap-3 rounded-xl border border-light-grey p-4"
            >
              <h3 className="text-lg font-semibold">Add a product</h3>
              <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                <div className="flex flex-col gap-1">
                  <label htmlFor="line-product" className="text-md font-semibold">
                    Product
                  </label>
                  <select
                    id="line-product"
                    value={prodCode}
                    onChange={(e) => setProdCode(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Choose a product</option>
                    {products.map((p) => (
                      <option
                        key={p.prodCode}
                        value={p.prodCode}
                        disabled={p.unitPrice === null || usedCodes.has(p.prodCode)}
                      >
                        {p.description} ({p.prodCode})
                        {usedCodes.has(p.prodCode)
                          ? " — already on this sale"
                          : p.unitPrice === null
                            ? " — no price on this date"
                            : ` — ${money(p.unitPrice)}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="line-quantity" className="text-md font-semibold">
                    Quantity
                  </label>
                  <input
                    id="line-quantity"
                    inputMode="decimal"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <p className="text-sm text-dark-grey" aria-live="polite">
                {picked?.unitPrice != null ? (
                  <>
                    Unit price {money(picked.unitPrice)} (price in force on{" "}
                    {sale.salesDate}, set {picked.priceDate})
                    {previewTotal !== null && <> · Line total {money(previewTotal)}</>}
                  </>
                ) : (
                  <>
                    The unit price is filled in from the price history as of the sales
                    date ({sale.salesDate}).
                  </>
                )}
              </p>
              {addError && (
                <p role="alert" className="text-sm text-red-800">
                  {addError}
                </p>
              )}
              <div>
                <button
                  type="submit"
                  disabled={adding}
                  className="rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-60"
                >
                  Add line
                </button>
              </div>
            </form>
          )}
        </div>

        <footer className="flex justify-end border-t border-light-grey p-6">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-md border border-light-grey bg-white px-4 py-2 transition-colors duration-200 ease-in-out hover:bg-light-grey"
          >
            Close
          </button>
        </footer>
      </dialog>

      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.description} from this sale?`}
          confirmLabel="Remove line"
          busyLabel="Removing..."
          busy={removeBusy}
          error={removeError}
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        >
          The line ({removing.quantity} {removing.unit}) is deleted for good and the
          sale total goes down. You can add the product again afterwards.
        </ConfirmDialog>
      )}
    </>
  );
}

export default SaleDetailsDialog;

// frontend/src/components/sales/LineItemFormModal.tsx
import { useEffect, useMemo, useState } from "react";
import type {
  ProductOption,
  SaleLine,
  SaleLineFormValues,
} from "../lib/salesDetail.types";

interface Props {
  open: boolean;
  mode: "add" | "edit";
  initial?: SaleLine | null;
  products: ProductOption[];
  /** Already-used product codes on this sale (composite PK is transNo+prodCode). */
  usedProductCodes: string[];
  onClose: () => void;
  onSubmit: (values: SaleLineFormValues) => Promise<void>;
}

const peso = (n: number) =>
  n.toLocaleString("en-PH", { style: "currency", currency: "PHP" });

export default function LineItemFormModal({
  open,
  mode,
  initial,
  products,
  usedProductCodes,
  onClose,
  onSubmit,
}: Props) {
  const [prodCode, setProdCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initial) {
      setProdCode(initial.prodCode);
      setQuantity(String(initial.quantity));
    } else {
      setProdCode("");
      setQuantity("1");
    }
    setError(null);
  }, [open, mode, initial]);

  const selected = useMemo(
    () => products.find((p) => p.prodCode === prodCode),
    [products, prodCode],
  );

  const qtyNum = Number(quantity) || 0;
  const previewTotal =
    selected && selected.priceOnSaleDate != null
      ? qtyNum * selected.priceOnSaleDate
      : null;

  const available = useMemo(
    () =>
      products.filter(
        (p) =>
          !usedProductCodes.includes(p.prodCode) ||
          p.prodCode === initial?.prodCode,
      ),
    [products, usedProductCodes, initial],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodCode) return setError("Please choose a product.");
    if (!qtyNum || qtyNum <= 0)
      return setError("Quantity must be greater than zero.");
    if (selected && selected.priceOnSaleDate == null) {
      return setError("This product has no price in force on the sale date.");
    }
    setSaving(true);
    try {
      await onSubmit({ prodCode, quantity });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-md rounded-xl bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-800">
            {mode === "add"
              ? "Add Line Item"
              : `Edit Line · ${initial?.prodCode}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error && (
            <div className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Product
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              value={prodCode}
              onChange={(e) => setProdCode(e.target.value)}
              disabled={mode === "edit"}
            >
              <option value="">— Select product —</option>
              {available.map((p) => (
                <option key={p.prodCode} value={p.prodCode}>
                  {p.prodCode} · {p.description}
                  {p.priceOnSaleDate != null
                    ? ` · ${peso(p.priceOnSaleDate)}`
                    : " · no price"}
                </option>
              ))}
            </select>
            {mode === "edit" && (
              <p className="mt-1 text-xs text-slate-400">
                Product is part of the line's primary key and cannot be changed.
              </p>
            )}
          </div>

          {selected && (
            <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Unit: <span className="font-medium">{selected.unit}</span> · Price
              on sale date:{" "}
              {selected.priceOnSaleDate != null ? (
                <span className="font-medium">
                  {peso(selected.priceOnSaleDate)}
                </span>
              ) : (
                <span className="text-rose-600">none</span>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">
              Quantity
            </label>
            <input
              type="number"
              min="1"
              step="1"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm">
            <span className="text-slate-500">Line total (derived)</span>
            <span className="font-semibold text-slate-900">
              {previewTotal != null ? peso(previewTotal) : "—"}
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : mode === "add" ? "Add Line" : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

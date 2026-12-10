import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { money } from "../lib/products";
import { checkQuantity, round2, type ProductOption } from "../lib/sales";

export type AddLineHandle = { focus: () => void };

type AddLineFormProps = {
  products: ProductOption[];
  /** Products already on the sale: one line per product, so they cannot be picked again */
  usedCodes: Set<string>;
  salesDate: string;
  /** The sale total the server sent last. Only used for the "new sale total" preview. */
  saleTotal: number;
  /** Asks the server. Resolves with the message to show, or null when the line was added. */
  onAdd: (prodCode: string, quantity: string) => Promise<string | null>;
};

const inputClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";

// Why an option cannot be picked, in the words of the picker in the wireframe
function reasonDisabled(
  p: ProductOption,
  used: boolean,
  salesDate: string,
): string | null {
  if (used) return "already on this sale";
  if (p.unitPrice === null) return `no price on ${salesDate}`;
  return null;
}

/**
 * Add a product to the sale. The unit price is never typed: the server looks it up in the price
 * history as of the sales date, and this form only previews it.
 */
const AddLineForm = forwardRef<AddLineHandle, AddLineFormProps>(
  function AddLineForm(
    { products, usedCodes, salesDate, saleTotal, onAdd },
    ref,
  ) {
    const uid = useId();
    const productId = `${uid}-product`;
    const quantityId = `${uid}-quantity`;
    const selectRef = useRef<HTMLSelectElement>(null);
    const [prodCode, setProdCode] = useState("");
    const [quantity, setQuantity] = useState("");
    const [quantityError, setQuantityError] = useState("");
    const [serverError, setServerError] = useState("");
    const [adding, setAdding] = useState(false);

    useImperativeHandle(ref, () => ({
      focus: () => selectRef.current?.focus(),
    }));

    const picked = products.find((p) => p.prodCode === prodCode);
    const quantityOk = checkQuantity(quantity) === null;
    const previewLine =
      picked?.unitPrice != null && quantityOk
        ? round2(Number(quantity) * picked.unitPrice)
        : null;

    const submit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (adding) return;
      const problem = checkQuantity(quantity);
      setQuantityError(problem ?? "");
      setServerError(prodCode ? "" : "Product is required.");
      if (!prodCode || problem) return;
      setAdding(true);
      const message = await onAdd(prodCode, quantity.trim());
      setAdding(false);
      if (message) {
        setServerError(message); // the form keeps what was typed
        return;
      }
      setProdCode("");
      setQuantity("");
      setServerError("");
      selectRef.current?.focus();
    };

    return (
      <form
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-3 rounded-xl border border-light-grey p-4"
      >
        <h3 className="text-lg font-semibold">Add a product</h3>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-1">
            <label htmlFor={productId} className="text-md font-semibold">
              Product
            </label>
            <select
              ref={selectRef}
              id={productId}
              value={prodCode}
              onChange={(e) => setProdCode(e.target.value)}
              className={inputClass}
            >
              <option value="">Choose a product</option>
              {products.map((p) => {
                const reason = reasonDisabled(
                  p,
                  usedCodes.has(p.prodCode),
                  salesDate,
                );
                return (
                  <option
                    key={p.prodCode}
                    value={p.prodCode}
                    disabled={!!reason}
                  >
                    {p.description} ({p.prodCode}) —{" "}
                    {reason ?? money(p.unitPrice)}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={quantityId} className="text-md font-semibold">
              Quantity{picked ? ` (${picked.unit})` : ""}
            </label>
            <input
              id={quantityId}
              inputMode="decimal"
              value={quantity}
              placeholder="0"
              aria-invalid={quantityError ? true : undefined}
              onChange={(e) => setQuantity(e.target.value)}
              className={`${inputClass} text-right ${
                quantityError ? "ring-2 ring-red-800" : ""
              }`}
            />
          </div>
        </div>

        {quantityError && (
          <p role="alert" className="text-sm text-red-800">
            {quantityError}
          </p>
        )}
        {serverError && (
          <p role="alert" className="text-sm text-red-800">
            {serverError}
          </p>
        )}

        <p className="text-sm text-dark-grey" aria-live="polite">
          {picked?.unitPrice != null ? (
            <>
              Unit price <b>{money(picked.unitPrice)}</b> (in force on{" "}
              {salesDate}
              {picked.priceDate ? `, set ${picked.priceDate}` : ""})
              {previewLine !== null && (
                <>
                  {" "}
                  · Line total <b>{money(previewLine)}</b> · New sale total{" "}
                  <b>{money(round2(saleTotal + previewLine))}</b>
                </>
              )}
            </>
          ) : (
            <>
              The unit price is filled in from the price history as of the sales
              date ({salesDate}).
            </>
          )}
        </p>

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
    );
  },
);

export default AddLineForm;

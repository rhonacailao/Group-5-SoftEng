import { useState } from "react";
import { money } from "../lib/products";
import { checkQuantity, type ApiSale, type SaleLine } from "../lib/sales";
import Stamp from "./Stamp";

type SaleLinesTableProps = {
  /** null while the sale is still loading */
  sale: ApiSale | null;
  lines: SaleLine[];
  /** The load failed: no "Loading..." row, the banner above explains */
  loadFailed: boolean;
  /** Sale Detail rights (GET /api/menu). The server checks every request again. */
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  /** Admins and superadmins see who changed each line */
  seesStamps: boolean;
  /** Asks the server. Resolves with the message to show, or null when the quantity was saved. */
  onSaveQuantity: (line: SaleLine, quantity: string) => Promise<string | null>;
  onDelete: (line: SaleLine) => void;
};

const buttonClass =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";
const inputClass =
  "rounded-full bg-[#e0d3ca] px-4 py-2 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";

type RowProps = {
  line: SaleLine;
  canEdit: boolean;
  canDelete: boolean;
  seesStamps: boolean;
  onSaveQuantity: SaleLinesTableProps["onSaveQuantity"];
  onDelete: (line: SaleLine) => void;
};

function LineRow({
  line,
  canEdit,
  canDelete,
  seesStamps,
  onSaveQuantity,
  onDelete,
}: RowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(line.quantity));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const start = () => {
    setDraft(String(line.quantity));
    setError("");
    setEditing(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const problem = checkQuantity(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    const message = await onSaveQuantity(line, draft.trim());
    setSaving(false);
    if (message)
      setError(message); // the field keeps what was typed
    else setEditing(false);
  };

  return (
    <tr
      className={`border-t border-light-grey align-top ${editing ? "bg-cream" : ""}`}
    >
      <td className="px-3 py-2">
        {line.description}{" "}
        <span className="text-sm text-dark-grey">({line.prodCode})</span>
        {line.productDeleted && (
          <span className="ml-1 text-xs italic text-dark-grey">
            deleted product
          </span>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        {editing ? (
          <form
            noValidate
            onSubmit={save}
            className="flex flex-col items-end gap-1"
          >
            <span className="flex items-center justify-end gap-2">
              <input
                aria-label={`Quantity of ${line.description}`}
                aria-invalid={error ? true : undefined}
                inputMode="decimal"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className={`${inputClass} w-24 text-right ${error ? "ring-2 ring-red-800" : ""}`}
              />
              <span className="text-sm text-dark-grey">{line.unit}</span>
              <button type="submit" disabled={saving} className={buttonClass}>
                Save
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(false)}
                className={buttonClass}
              >
                Cancel
              </button>
            </span>
            {error && (
              <span role="alert" className="max-w-xs text-xs text-red-800">
                {error}
              </span>
            )}
          </form>
        ) : (
          <>
            {line.quantity}{" "}
            <span className="text-sm text-dark-grey">{line.unit}</span>
          </>
        )}
      </td>
      <td className="px-3 py-2 text-right">
        {line.unitPrice === null ? (
          <span className="font-semibold text-red-800">No price</span>
        ) : (
          <>
            {money(line.unitPrice)}
            {line.priceDate && (
              <span className="block text-xs text-dark-grey">
                since {line.priceDate}
              </span>
            )}
          </>
        )}
      </td>
      <td className="px-3 py-2 text-right font-semibold">
        {line.lineTotal === null ? "—" : money(line.lineTotal)}
      </td>
      {seesStamps && (
        <td className="px-3 py-2">
          <Stamp value={line.stamp} />
        </td>
      )}
      {(canEdit || canDelete) && (
        <td className="px-3 py-2">
          <div className="flex justify-end gap-2">
            {canEdit && !editing && (
              <button
                type="button"
                onClick={start}
                aria-label={`Edit quantity of ${line.description}`}
                className={buttonClass}
              >
                Edit
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(line)}
                aria-label={`Delete ${line.description}`}
                className={buttonClass}
              >
                Delete
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}

/** The lines of one sale, with the sale total underneath (always the server's figure). */
function SaleLinesTable({
  sale,
  lines,
  loadFailed,
  canAdd,
  canEdit,
  canDelete,
  seesStamps,
  onSaveQuantity,
  onDelete,
}: SaleLinesTableProps) {
  const showActions = canEdit || canDelete;
  const colCount = 4 + (showActions ? 1 : 0) + (seesStamps ? 1 : 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left">
        <caption className="sr-only">
          Lines of sale {sale?.transNo ?? ""}
        </caption>
        <thead className="text-sm text-dark-grey">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">
              Product
            </th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">
              Qty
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
          {!sale && !loadFailed && (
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
            <LineRow
              // A new quantity from the server starts the row fresh
              key={`${l.prodCode}-${l.quantity}`}
              line={l}
              canEdit={canEdit}
              canDelete={canDelete}
              seesStamps={seesStamps}
              onSaveQuantity={onSaveQuantity}
              onDelete={onDelete}
            />
          ))}
        </tbody>
        {sale && (
          <tfoot>
            <tr className="border-t-2 border-light-grey font-semibold">
              <td className="px-3 py-3" colSpan={3}>
                Sale total · {sale.lineCount}{" "}
                {sale.lineCount === 1 ? "line" : "lines"}
              </td>
              <td className="px-3 py-3 text-right">{money(sale.total)}</td>
              {seesStamps && <td />}
              {showActions && <td />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export default SaleLinesTable;

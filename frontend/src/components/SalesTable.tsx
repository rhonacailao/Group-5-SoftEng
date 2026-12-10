import { money } from "../lib/products";
import { personName, type ApiSale } from "../lib/sales";
import Badge from "./Badge";
import Card from "./Card";
import EmptyState from "./EmptyState";
import Stamp from "./Stamp";

type SalesTableProps = {
  rows: ApiSale[];
  /** First load: the table says so instead of showing nothing */
  loading: boolean;
  /** First load failed: the table explains and offers a retry */
  loadError: string | null;
  onRetry: () => void;
  /** What is typed in the search box: tells "nothing yet" apart from "nothing found" */
  search: string;
  onClearSearch: () => void;
  canAdd: boolean;
  onAdd: () => void;
  /** Any Sale Detail right: the Details button opens the lines */
  canOpen: boolean;
  seesStamps: boolean;
  onOpen: (sale: ApiSale) => void;
};

const actionButton =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";

const th = "px-4 py-3 font-semibold";

/** The sales list, newest sales date first, with its loading, error and empty states. */
function SalesTable({
  rows,
  loading,
  loadError,
  onRetry,
  search,
  onClearSearch,
  canAdd,
  onAdd,
  canOpen,
  seesStamps,
  onOpen,
}: SalesTableProps) {
  const colCount = 6 + (seesStamps ? 1 : 0) + (canOpen ? 1 : 0);
  const failed = loadError !== null;
  const filtering = search.trim() !== "";

  return (
    <Card className="overflow-x-auto p-2">
      <table className="w-full min-w-[48rem] text-left">
        <caption className="sr-only">Sales</caption>
        <thead className="text-sm text-dark-grey">
          <tr>
            <th scope="col" className={th}>
              Trans no
            </th>
            <th scope="col" className={th}>
              Sales date
            </th>
            <th scope="col" className={th}>
              Customer
            </th>
            <th scope="col" className={th}>
              Salesperson
            </th>
            <th scope="col" className={`${th} text-right`}>
              Lines
            </th>
            <th scope="col" className={`${th} text-right`}>
              Total
            </th>
            {seesStamps && (
              <th scope="col" className={th}>
                Stamp
              </th>
            )}
            {canOpen && (
              <th scope="col" className={th}>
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

          {/* Error state, first load */}
          {failed && (
            <tr className="border-t border-light-grey">
              <td colSpan={colCount}>
                <EmptyState
                  icon="fa-triangle-exclamation"
                  title="Couldn't load the sales"
                  action={
                    <button
                      type="button"
                      onClick={onRetry}
                      className={actionButton}
                    >
                      Try again
                    </button>
                  }
                >
                  {loadError}
                </EmptyState>
              </td>
            </tr>
          )}

          {/* Empty state: two different reasons, two different messages */}
          {!loading && !failed && rows.length === 0 && (
            <tr className="border-t border-light-grey">
              <td colSpan={colCount}>
                {filtering ? (
                  <EmptyState
                    icon="fa-magnifying-glass"
                    title="No sales match your search"
                    action={
                      <button
                        type="button"
                        onClick={onClearSearch}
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
                    icon="fa-cart-shopping"
                    title="No sales yet"
                    action={
                      canAdd ? (
                        <button
                          type="button"
                          onClick={onAdd}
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
            <tr
              key={s.transNo}
              className="border-t border-light-grey align-top"
            >
              <th scope="row" className="px-4 py-3 font-semibold">
                {s.transNo}
              </th>
              <td className="whitespace-nowrap px-4 py-3">{s.salesDate}</td>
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
                {s.salesperson ? personName(s.salesperson) : "—"}
              </td>
              <td className="px-4 py-3 text-right">{s.lineCount}</td>
              <td className="px-4 py-3 text-right">
                {money(s.total)}
                {s.unpricedLines > 0 && (
                  <div className="mt-1">
                    <Badge variant="danger">{s.unpricedLines} unpriced</Badge>
                  </div>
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
                    onClick={() => onOpen(s)}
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
  );
}

export default SalesTable;

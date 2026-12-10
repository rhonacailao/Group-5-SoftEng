type SalesPaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
};

const actionButton =
  "rounded-md border border-light-grey bg-white px-3 py-1 text-sm transition-colors duration-200 ease-in-out hover:bg-light-grey disabled:opacity-60";

/** "Showing 1–8 of 8 · newest sales date first", with Previous / Next. */
function SalesPagination({
  page,
  pageSize,
  total,
  onPage,
}: SalesPaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 px-2 text-sm text-dark-grey"
    >
      <span>
        Showing {(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)}{" "}
        of {total} · newest sales date first
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={actionButton}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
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
          onClick={() => onPage(page + 1)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

export default SalesPagination;

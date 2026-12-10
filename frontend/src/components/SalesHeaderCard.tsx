// frontend/src/components/sales/SalesHeaderCard.tsx
import type { SaleHeader, SaleTotals } from "../lib/salesDetail.types";
import StampCell from "./StampCell";

interface Props {
  header: SaleHeader;
  totals: SaleTotals;
  showAudit: boolean; // Admin/Superadmin only
}

const peso = (n: number) =>
  n.toLocaleString("en-PH", { style: "currency", currency: "PHP" });

export default function SalesHeaderCard({ header, totals, showAudit }: Props) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Sale
          </p>
          <h1 className="font-mono text-2xl font-bold text-slate-900">
            {header.transNo}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {new Date(header.salesDate).toLocaleDateString("en-PH", {
              year: "numeric",
              month: "long",
              day: "2-digit",
            })}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
          <span className="text-slate-400">Customer</span>
          <span className="font-medium text-slate-800">
            {header.custName}{" "}
            <span className="text-slate-400">({header.custNo})</span>
          </span>
          <span className="text-slate-400">Sold by</span>
          <span className="font-medium text-slate-800">
            {header.empName}{" "}
            <span className="text-slate-400">({header.empNo})</span>
          </span>
        </div>

        <div className="text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Sale Total
          </p>
          <p className="text-2xl font-bold text-slate-900">
            {peso(totals.subtotal)}
          </p>
          <p className="text-xs text-slate-500">
            {totals.lineCount} active line{totals.lineCount === 1 ? "" : "s"} ·{" "}
            {totals.itemCount} item{totals.itemCount === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {showAudit && (
        <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <span className="text-slate-400">Header stamp:</span>
          <StampCell stamp={header.stamp} />
        </div>
      )}
    </section>
  );
}

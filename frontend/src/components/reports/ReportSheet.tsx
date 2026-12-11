import type { Report, ReportColumn, ReportRow } from "../../lib/reportApi";
import EmptyState from "../EmptyState";

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const isNumeric = (c: ReportColumn) => c.type === "money" || c.type === "number";

function cell(value: ReportRow[string], type: ReportColumn["type"]) {
  if (value === null || value === undefined || value === "") return "—";
  if (type === "money" && typeof value === "number") return money.format(value);
  return String(value);
}

/** The printable part: heading, filters used, table. */
export default function ReportSheet({ report }: { report: Report }) {
  const { start, end, topN, status, empNo, deptCode, jobCode } = report.filters;
  const used = [
    start && `${start} to ${end}`,
    topN && `Top ${topN}`,
    status && `Status: ${status}`,
    empNo && `Employee ${empNo}`,
    deptCode && `Department ${deptCode}`,
    jobCode && `Job ${jobCode}`,
  ].filter(Boolean);

  return (
    <>
      <header className="border-b-2 border-fire pb-3 print:text-center">
        <h2 className="text-2xl font-bold">{report.title}</h2>
        {used.length > 0 && <p className="text-sm font-semibold">{used.join(", ")}</p>}
        <p className="text-sm text-dark-grey">
          {report.total} row{report.total === 1 ? "" : "s"}, generated {new Date(report.generatedAt).toLocaleString()}
        </p>
        {report.truncated && (
          <p className="text-sm font-semibold">Only the first {report.total} rows are shown. Narrow the filters.</p>
        )}
      </header>
      {report.total === 0 ? (
        <EmptyState title="No rows match" icon="fa-file-circle-xmark">Change the filters and try again.</EmptyState>
      ) : (
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-left text-sm print:text-xs">
            <thead>
              <tr>
                {report.columns.map((c) => (
                  <th key={c.key} scope="col" className={`border-b border-light-grey px-2 py-2 print:text-center ${isNumeric(c) ? "text-right" : ""}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, i) => (
                <tr key={i} className="break-inside-avoid border-b border-light-grey/60">
                  {report.columns.map((c) => (
                    <td key={c.key} className={`px-2 py-1 print:text-center ${isNumeric(c) ? "text-right tabular-nums" : ""}`}>
                      {cell(row[c.key], c.type)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

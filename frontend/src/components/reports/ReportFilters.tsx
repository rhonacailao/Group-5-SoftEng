import type { FilterKind, Filters } from "../../lib/reportConfig";

export const inputClass =
  "rounded-md border border-light-grey bg-white px-3 py-2 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-fire-light";

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string };

export function Field({ label, className = "", ...props }: FieldProps) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input className={`${inputClass} ${className}`} {...props} />
    </label>
  );
}

type Props = { kind: FilterKind; value: Filters; onChange: (next: Filters) => void };

export default function ReportFilters({ kind, value, onChange }: Props) {
  const bind = (name: string) => ({
    value: value[name] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange({ ...value, [name]: e.target.value }),
  });

  if (kind === "status")
    return (
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Status
        <select className={inputClass} {...bind("status")} value={value.status ?? "active"}>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="all">All</option>
        </select>
      </label>
    );
  if (kind === "history")
    return (
      <>
        <Field label="Employee no." maxLength={5} placeholder="00001" {...bind("empNo")} />
        <Field label="Department code" maxLength={4} placeholder="IT" {...bind("deptCode")} />
        <Field label="Job code" maxLength={4} placeholder="PR1" {...bind("jobCode")} />
      </>
    );
  if (kind === "top")
    return (
      <>
        <Field label="From" type="date" max={value.end || undefined} {...bind("start")} />
        <Field label="To" type="date" min={value.start || undefined} {...bind("end")} />
        <Field label="Top N (1 to 100)" type="number" min={1} max={100} className="w-28" {...bind("topN")} />
      </>
    );
  return null;
}

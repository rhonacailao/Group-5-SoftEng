import { useEffect, useRef, useState } from "react";
import TextField from "./TextField";

export type SaleValues = { salesDate: string; custNo: string; empNo: string };

export type CustomerOption = { custNo: string; custName: string };
export type SalespersonOption = {
  empNo: string;
  lastName: string;
  firstName: string;
  jobDesc: string | null;
};

type SaleDialogProps = {
  /** Transaction number shown (read-only) under the title, e.g. "TR000125" */
  transNo: string;
  /** Today as YYYY-MM-DD: the first sales date, and the latest one allowed */
  today: string;
  customers: CustomerOption[];
  /** The people who were working here on the chosen sales date */
  salespeople: SalespersonOption[];
  /** True while the salesperson list is being reloaded for a new date */
  loadingSalespeople?: boolean;
  /** Called when the sales date changes, so the page can load the people for that day */
  onDateChange: (date: string) => void;
  onSave: (values: SaleValues) => void;
  onClose: () => void;
  /** Message from the server (e.g. "Customer is required."), shown above the buttons */
  error?: string;
  /** True while the request is running, so the form cannot be sent twice */
  busy?: boolean;
};

const selectClass =
  "w-full appearance-none rounded-full bg-[#e0d3ca] py-2 pl-4 pr-11 text-dark focus:outline-none focus:ring-2 focus:ring-fire-light disabled:opacity-60";

// A drop-down in the same style as the pay terms one in the customer dialog
function Select({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-md font-semibold">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          name={id}
          required
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={selectClass}
        >
          <option value="">{placeholder}</option>
          {children}
        </select>
        <i
          className="fa-solid fa-chevron-down pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-dark-grey"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

/** New sale: the header only (date, customer, salesperson). The lines are added after it is saved. */
function SaleDialog({
  transNo,
  today,
  customers,
  salespeople,
  loadingSalespeople = false,
  onDateChange,
  onSave,
  onClose,
  error,
  busy = false,
}: SaleDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [salesDate, setSalesDate] = useState(today);
  const [custNo, setCustNo] = useState("");
  const [picked, setPicked] = useState("");

  // The salesperson that was picked only counts while that person is in the list for the chosen date.
  // Changing the date to a day they did not work here clears the choice without any extra effect.
  const empNo = salespeople.some((p) => p.empNo === picked) ? picked : "";

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="sale-title"
      className="m-auto w-full max-w-lg rounded-xl bg-white p-0 text-dark shadow-lg backdrop:bg-dark/60"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ salesDate, custNo, empNo });
        }}
      >
        <header className="border-b border-light-grey p-6">
          <h2 id="sale-title" className="text-2xl font-bold">
            New sale
          </h2>
          <p className="mt-1 text-sm text-dark-grey">
            Transaction no. {transNo}
          </p>
        </header>

        <div className="flex flex-col gap-4 p-6">
          <TextField
            id="salesDate"
            type="date"
            label="Sales date"
            max={today}
            value={salesDate}
            onChange={(e) => {
              setSalesDate(e.target.value);
              if (e.target.value) onDateChange(e.target.value);
            }}
          />
          <Select
            id="custNo"
            label="Customer"
            value={custNo}
            onChange={setCustNo}
            placeholder="Choose a customer"
          >
            {customers.map((c) => (
              <option key={c.custNo} value={c.custNo}>
                {c.custName} ({c.custNo})
              </option>
            ))}
          </Select>
          <Select
            id="empNo"
            label="Salesperson"
            value={empNo}
            onChange={setPicked}
            placeholder={
              loadingSalespeople ? "Loading..." : "Choose a salesperson"
            }
            disabled={loadingSalespeople}
          >
            {salespeople.map((p) => (
              <option key={p.empNo} value={p.empNo}>
                {p.lastName}, {p.firstName}
                {p.jobDesc ? ` — ${p.jobDesc}` : ""}
              </option>
            ))}
          </Select>
          <p className="text-sm text-dark-grey">
            Only people who were working here on the sales date are listed.
          </p>
        </div>

        {error && (
          <p role="alert" className="px-6 pb-2 text-sm text-red-800">
            {error}
          </p>
        )}

        <footer className="flex justify-end gap-3 border-t border-light-grey p-6">
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="rounded-md border border-light-grey bg-white px-4 py-2 transition-colors duration-200 ease-in-out hover:bg-light-grey"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || loadingSalespeople}
            className="rounded-md bg-fire px-4 py-2 text-white shadow-lg transition-colors duration-200 ease-in-out hover:bg-fire-light disabled:opacity-60"
          >
            Save sale
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export default SaleDialog;

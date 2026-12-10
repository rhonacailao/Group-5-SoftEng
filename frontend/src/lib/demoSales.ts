import { ApiError } from "./api";

// Sample sales for the offline demo account (see authStore.ts). The demo has no server session,
// so SalesPage reads and writes this in-memory list instead of calling /api/sales.
// The rows are real rows of the sales table in HopeDB_audit.sql. Changes live in this browser tab
// only and are gone after a refresh.

export type DemoSale = {
  transNo: string;
  code: string;
  salesDate: string;
  customer: { custNo: string; custName: string } | null;
  salesperson: { empNo: string; lastName: string; firstName: string } | null;
  lineCount: number;
  total: number;
  unpricedLines: number;
};

type Values = { salesDate: string; custNo: string; empNo: string };

/** The demo user is an admin, so it gets every sales right. */
export const DEMO_SALE_RIGHTS = [
  "SALE_ADD",
  "SALE_EDIT",
  "SALE_DELETE",
  "SALE_DETAIL_VIEW",
  "SALE_DETAIL_ADD",
  "SALE_DETAIL_EDIT",
  "SALE_DETAIL_DELETE",
];

const CUSTOMERS: { custNo: string; custName: string; payTerm: string }[] = [
  { custNo: "C0001", custName: "Globus Medical, Inc", payTerm: "30D" },
  { custNo: "C0002", custName: "RF Industries, Inc", payTerm: "45D" },
  { custNo: "C0003", custName: "Trisha Macdowell", payTerm: "COD" },
  { custNo: "C0004", custName: "HMS Holdings, Inc", payTerm: "45D" },
  { custNo: "C0005", custName: "Christian Andersen", payTerm: "COD" },
  { custNo: "C0006", custName: "Astronics, Inc", payTerm: "30D" },
];

// [empNo, lastName, firstName, jobDesc, hireDate, sepDate]
const PEOPLE: [string, string, string, string, string, string | null][] = [
  ["00005", "King", "Don", "Sales Agent 2", "2010-06-23", null],
  ["00015", "Zulueta", "Maggie", "Sales Agent 1", "2010-07-05", "2011-03-30"],
  ["00017", "Celestino", "Nelia", "Supervisor", "2010-07-05", null],
  ["00019", "Esperanza", "Nehemiah", "Sales Agent 2", "2010-07-05", "2014-04-28"],
  ["00021", "Manchester", "Chelie", "Sales Agent 2", "2010-07-05", null],
  ["00025", "Macapagal", "Ivy", "Sales Agent 1", "2010-07-05", null],
];

const person = (empNo: string) => {
  const p = PEOPLE.find((x) => x[0] === empNo);
  return p ? { empNo: p[0], lastName: p[1], firstName: p[2] } : null;
};
const customer = (custNo: string) => {
  const c = CUSTOMERS.find((x) => x.custNo === custNo);
  return c ? { custNo: c.custNo, custName: c.custName } : null;
};

// [transNo, salesDate, custNo, empNo, lines, total]
const SEED: [string, string, string, string, number, number][] = [
  ["TR000001", "2010-06-27", "C0001", "00005", 4, 3284.7],
  ["TR000002", "2010-07-05", "C0003", "00005", 2, 1581.72],
  ["TR000003", "2010-07-05", "C0002", "00015", 1, 7.5],
  ["TR000004", "2010-07-07", "C0004", "00017", 6, 4395.0],
  ["TR000005", "2010-07-09", "C0005", "00019", 2, 924.99],
  ["TR000006", "2010-07-07", "C0001", "00005", 1, 1050.0],
  ["TR000007", "2010-07-07", "C0002", "00015", 1, 57.74],
  ["TR000008", "2010-07-10", "C0006", "00021", 3, 612.3],
];

let sales: DemoSale[] = SEED.map(([transNo, salesDate, custNo, empNo, lineCount, total]) => ({
  transNo,
  code: transNo,
  salesDate,
  customer: customer(custNo),
  salesperson: person(empNo),
  lineCount,
  total,
  unpricedLines: 0,
}));

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const nextNo = () =>
  `TR${String(Math.max(0, ...sales.map((s) => Number(s.transNo.slice(2)))) + 1).padStart(6, "0")}`;

export function demoList({ query, page, pageSize }: { query: string; page: number; pageSize: number }) {
  const q = query.trim().toLowerCase();
  const matches = (s: DemoSale) =>
    q === "" ||
    [
      s.transNo,
      s.salesDate,
      s.customer?.custNo,
      s.customer?.custName,
      s.salesperson?.empNo,
      s.salesperson?.lastName,
      s.salesperson?.firstName,
      `${s.salesperson?.firstName} ${s.salesperson?.lastName}`,
      `${s.salesperson?.lastName} ${s.salesperson?.firstName}`,
      `${s.salesperson?.lastName}, ${s.salesperson?.firstName}`,
    ].some((text) => (text ?? "").toLowerCase().includes(q));
  const sorted = sales
    .filter(matches)
    .sort((a, b) => b.salesDate.localeCompare(a.salesDate) || b.transNo.localeCompare(a.transNo));
  return {
    ok: true as const,
    sales: sorted.slice((page - 1) * pageSize, page * pageSize),
    total: sorted.length,
    page,
    pageSize,
  };
}

export const demoNextNumber = () => ({ ok: true as const, transNo: nextNo() });

export const demoCustomers = () => ({ ok: true as const, customers: CUSTOMERS });

export function demoSalespeople(date: string) {
  return {
    ok: true as const,
    salespeople: PEOPLE.filter((p) => p[4] <= date && (p[5] === null || p[5] >= date)).map((p) => ({
      empNo: p[0],
      lastName: p[1],
      firstName: p[2],
      jobDesc: p[3],
    })),
  };
}

export function demoCreate(input: Values) {
  const errors: Record<string, string> = {};
  if (!input.salesDate) errors.salesDate = "Sales date is required.";
  else if (input.salesDate > today()) errors.salesDate = "Sales date cannot be in the future.";
  if (!input.custNo) errors.custNo = "Customer is required.";
  else if (!customer(input.custNo)) errors.custNo = "That customer does not exist.";
  if (!input.empNo) errors.empNo = "Salesperson is required.";
  else if (!person(input.empNo)) errors.empNo = "That salesperson does not exist.";
  else if (!errors.salesDate && !demoSalespeople(input.salesDate).salespeople.some((p) => p.empNo === input.empNo)) {
    const p = person(input.empNo);
    errors.empNo = `${p?.firstName} ${p?.lastName} was not employed on ${input.salesDate}.`;
  }
  if (Object.keys(errors).length > 0) throw new ApiError("Please check the form.", 400, undefined, errors);
  const transNo = nextNo();
  const sale: DemoSale = {
    transNo,
    code: transNo,
    salesDate: input.salesDate,
    customer: customer(input.custNo),
    salesperson: person(input.empNo),
    lineCount: 0,
    total: 0,
    unpricedLines: 0,
  };
  sales = [sale, ...sales];
  return { ok: true as const, sale };
}

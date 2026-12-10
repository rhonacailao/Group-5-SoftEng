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

// [transNo, salesDate, custNo, empNo]
const SEED: [string, string, string, string][] = [
  ["TR000001", "2010-06-27", "C0001", "00005"],
  ["TR000002", "2010-07-05", "C0003", "00005"],
  ["TR000003", "2010-07-05", "C0002", "00015"],
  ["TR000004", "2010-07-07", "C0004", "00017"],
  ["TR000005", "2010-07-09", "C0005", "00019"],
  ["TR000006", "2010-07-07", "C0001", "00005"],
  ["TR000007", "2010-07-07", "C0002", "00015"],
  ["TR000008", "2010-07-10", "C0006", "00021"],
];

// Sample products with a price history: [prodCode, description, unit, [effectiveDate, unitPrice][]]
const PRODUCTS: [string, string, string, [string, number][]][] = [
  ["AK0002", "Industrial Widget A", "pc", [["2010-01-01", 120], ["2011-01-01", 135]]],
  ["AD0001", "Copper Wire 2mm", "mtr", [["2010-01-01", 15.5]]],
  ["MD0003", "Safety Gloves", "pkg", [["2010-01-01", 7.5], ["2010-07-01", 8.25]]],
  ["AM0004", "Steel Bracket", "pc", [["2010-03-01", 42.9]]],
  ["AP0002", "Hydraulic Oil", "ltr", [["2010-01-01", 30]]],
  ["ZZ0009", "Prototype Valve (new in 2012)", "pc", [["2012-01-01", 500]]],
];

// Sample lines: [transNo, prodCode, quantity]
const SEED_LINES: [string, string, number][] = [
  ["TR000001", "AK0002", 10],
  ["TR000001", "AD0001", 40],
  ["TR000001", "MD0003", 12],
  ["TR000002", "AM0004", 5],
  ["TR000002", "AP0002", 3],
  ["TR000003", "MD0003", 1],
  ["TR000004", "AK0002", 20],
  ["TR000004", "AM0004", 30],
  ["TR000006", "AK0002", 4],
  ["TR000008", "AP0002", 6],
  ["TR000008", "AD0001", 10],
];

let lines: Record<string, { prodCode: string; quantity: number }[]> = {};
for (const [t, prodCode, quantity] of SEED_LINES) (lines[t] ??= []).push({ prodCode, quantity });

const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// The price in force on a date: the newest one that started on or before it. Never stored with the line.
function priceOn(prodCode: string, date: string) {
  const history = PRODUCTS.find((p) => p[0] === prodCode)?.[3] ?? [];
  const hit = history.filter(([eff]) => eff <= date).sort((a, b) => b[0].localeCompare(a[0]))[0];
  return hit ? { unitPrice: hit[1], priceDate: hit[0] } : { unitPrice: null, priceDate: null };
}

const totalsOf = (s: { transNo: string; salesDate: string }) => {
  const own = lines[s.transNo] ?? [];
  let total = 0;
  let unpricedLines = 0;
  for (const l of own) {
    const { unitPrice } = priceOn(l.prodCode, s.salesDate);
    if (unitPrice === null) unpricedLines += 1;
    else total += l.quantity * unitPrice;
  }
  return { lineCount: own.length, total: cents(total), unpricedLines };
};

let sales: DemoSale[] = SEED.map(([transNo, salesDate, custNo, empNo]) => ({
  transNo,
  code: transNo,
  salesDate,
  customer: customer(custNo),
  salesperson: person(empNo),
  lineCount: 0,
  total: 0,
  unpricedLines: 0,
}));
sales = sales.map((s) => ({ ...s, ...totalsOf(s) }));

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

// ---------- Sale details (lines) ----------

const fail = (status: number, message: string, errors?: Record<string, string>, code?: string) =>
  new ApiError(message, status, code, errors);

const findSale = (transNo: string) => {
  const sale = sales.find((s) => s.transNo === transNo.trim().toUpperCase());
  if (!sale) throw fail(404, "Sale not found");
  return sale;
};

const lineOf = (sale: DemoSale, l: { prodCode: string; quantity: number }) => {
  const p = PRODUCTS.find((x) => x[0] === l.prodCode)!;
  const { unitPrice, priceDate } = priceOn(l.prodCode, sale.salesDate);
  return {
    prodCode: l.prodCode,
    description: p[1],
    unit: p[2],
    quantity: l.quantity,
    unitPrice,
    priceDate,
    lineTotal: unitPrice === null ? null : cents(l.quantity * unitPrice),
    productDeleted: false,
  };
};

const refresh = (sale: DemoSale) => {
  Object.assign(sale, totalsOf(sale));
  return { ...sale };
};

export function demoGetSale(transNo: string) {
  const sale = findSale(transNo);
  const own = [...(lines[sale.transNo] ?? [])].sort((a, b) => a.prodCode.localeCompare(b.prodCode));
  return { ok: true as const, sale: { ...sale }, lines: own.map((l) => lineOf(sale, l)) };
}

export function demoProducts(transNo: string) {
  const sale = findSale(transNo);
  return {
    ok: true as const,
    products: PRODUCTS.map(([prodCode, description, unit]) => ({
      prodCode,
      description,
      unit,
      ...priceOn(prodCode, sale.salesDate),
    })).sort((a, b) => a.description.localeCompare(b.description)),
  };
}

// Same rules as the server: 0.01 to 99999999.99, at most 2 decimals
function readQuantity(value: unknown): { value: number } | { error: string } {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (text === "") return { error: "Quantity is required." };
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) {
    return { error: "Quantity must be a number with at most 2 decimals." };
  }
  if (Number(text) <= 0) return { error: "Quantity must be more than 0." };
  return { value: Number(text) };
}

export function demoAddLine(transNo: string, input: { prodCode: string; quantity: string | number }) {
  const sale = findSale(transNo);
  const errors: Record<string, string> = {};
  const product = PRODUCTS.find((p) => p[0] === input.prodCode);
  if (!input.prodCode) errors.prodCode = "Product is required.";
  else if (!product) errors.prodCode = "That product does not exist.";
  else if (priceOn(product[0], sale.salesDate).unitPrice === null) {
    errors.prodCode = `${product[1]} (${product[0]}) has no price on ${sale.salesDate}.`;
  }
  const qty = readQuantity(input.quantity);
  if ("error" in qty) errors.quantity = qty.error;
  if (Object.keys(errors).length > 0) throw fail(400, "Please check the form.", errors);
  const own = (lines[sale.transNo] ??= []);
  if (own.some((l) => l.prodCode === input.prodCode)) {
    const message = `${product![1]} (${input.prodCode}) is already on this sale. Edit its quantity instead.`;
    throw fail(409, message, { prodCode: message }, "DUPLICATE_LINE");
  }
  const line = { prodCode: input.prodCode, quantity: (qty as { value: number }).value };
  own.push(line);
  return { ok: true as const, line: lineOf(sale, line), sale: refresh(sale) };
}

export function demoUpdateLine(transNo: string, prodCode: string, input: { quantity: string | number }) {
  const sale = findSale(transNo);
  const line = (lines[sale.transNo] ?? []).find((l) => l.prodCode === prodCode);
  if (!line) throw fail(404, "Line not found");
  const qty = readQuantity(input.quantity);
  if ("error" in qty) throw fail(400, "Please check the form.", { quantity: qty.error });
  line.quantity = qty.value;
  return { ok: true as const, line: lineOf(sale, line), sale: refresh(sale) };
}

export function demoRemoveLine(transNo: string, prodCode: string) {
  const sale = findSale(transNo);
  const own = lines[sale.transNo] ?? [];
  if (!own.some((l) => l.prodCode === prodCode)) throw fail(404, "Line not found");
  lines = { ...lines, [sale.transNo]: own.filter((l) => l.prodCode !== prodCode) };
  return { ok: true as const, sale: refresh(sale) };
}

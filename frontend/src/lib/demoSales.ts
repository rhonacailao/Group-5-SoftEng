import { ApiError } from "./api";
import { demoEmployees, makeJobHistoryStore, type DemoEmployee, type DemoHistoryRow } from "./demoEmployees";
import { today } from "./products";
import {
  checkAmount,
  checkQuantity,
  personName,
  round2,
  type ApiPayment,
  type ApiSale,
  type CustomerOption,
  type LineChange,
  type PaymentChange,
  type PaymentsResponse,
  type PaymentSummary,
  type ProductOption,
  type SaleLine,
  type SaleListParams,
  type SaleListResponse,
  type SalespersonOption,
  type SaleValues,
} from "./sales";

// Sample sales for the offline demo account (see saleApi.ts). Changes live in this browser tab
// only and are gone after a refresh. Like the server, removing a line really removes it, and
// there is no header edit; deleting a sale is a soft delete that can be restored (S4-DEV-07).

export const DEMO_SALE_RIGHTS = [
  "SALE_ADD",
  "SALE_DELETE",
  "SALE_DETAIL_VIEW", "SALE_DETAIL_ADD", "SALE_DETAIL_EDIT", "SALE_DETAIL_DELETE",
];

type Header = SaleValues & { transNo: string; deleted?: boolean };
type Line = { transNo: string; prodCode: string; quantity: number };

const CUSTOMERS = [
  { custNo: "C0001", custName: "Globus Medical, Inc" },
  { custNo: "C0002", custName: "RF Industries, Inc" },
  { custNo: "C0003", custName: "Trisha Macdowell" },
  { custNo: "C0004", custName: "HMS Holdings, Inc" },
  { custNo: "C0005", custName: "Christian Andersen" },
  { custNo: "C0006", custName: "Astronics, Inc" },
];

// price is null when the product has no price at all
const PRODUCTS = [
  { prodCode: "AD0001", description: "Copper Wire 2mm", unit: "mtr", price: 15.5, since: "2010-01-01" },
  { prodCode: "AK0002", description: "Industrial Widget A", unit: "pc", price: 120, since: "2010-01-01" },
  { prodCode: "AM0004", description: "Steel Bracket", unit: "pc", price: 42.9, since: "2010-03-01" },
  { prodCode: "AP0002", description: "Hydraulic Oil", unit: "ltr", price: 30, since: "2010-01-01" },
  { prodCode: "MD0003", description: "Safety Gloves", unit: "pkg", price: 8.25, since: "2010-07-01" },
  { prodCode: "ZZ0009", description: "Prototype Valve", unit: "pc", price: null, since: "" },
];

// [transNo, salesDate, custNo, empNo, lines as [prodCode, quantity]]
const SEED: [string, string, string, string, [string, number][]][] = [
  ["TR000001", "2010-06-27", "C0001", "00005", [["AD0001", 42], ["AP0002", 26]]],
  ["TR000002", "2010-07-05", "C0003", "00005", [["AK0002", 2]]],
  ["TR000003", "2010-07-05", "C0002", "00015", [["AK0002", 10], ["AM0004", 4], ["MD0003", 20]]],
  ["TR000004", "2010-07-07", "C0004", "00017", [["AD0001", 3], ["AK0002", 7], ["AM0004", 50], ["MD0003", 45]]],
  ["TR000005", "2010-07-09", "C0005", "00019", [["AK0002", 1]]],
  ["TR000006", "2010-07-07", "C0001", "00005", [["AP0002", 17], ["ZZ0009", 2]]],
  ["TR000007", "2010-07-07", "C0002", "00015", [["AD0001", 9], ["AK0002", 1], ["AM0004", 41]]],
  ["TR000008", "2010-07-10", "C0006", "00021", [["AD0001", 21], ["AK0002", 8]]],
];

const headers: Header[] = SEED.map(([transNo, salesDate, custNo, empNo]) => ({ transNo, salesDate, custNo, empNo }));
let lines: Line[] = SEED.flatMap(([transNo, , , , items]) =>
  items.map(([prodCode, quantity]) => ({ transNo, prodCode, quantity })),
);

// ---------- helpers ----------
const fail = (errors: Record<string, string>) => {
  if (Object.keys(errors).length > 0)
    throw new ApiError("Please check the form.", 400, undefined, errors);
};

const employees = () =>
  demoEmployees.list({ tab: "all", query: "", page: 1, pageSize: 1000 }).items as DemoEmployee[];

/** People employed on the date, with the job they held then. */
function peopleOn(date: string): SalespersonOption[] {
  return employees()
    .filter((e) => e.status === "Active" && e.hireDate <= date && (!e.sepDate || e.sepDate >= date))
    .map((e) => {
      const history = makeJobHistoryStore(e.code).list({ tab: "active", query: "", page: 1, pageSize: 1000 })
        .items as DemoHistoryRow[]; // newest first
      return {
        empNo: e.code,
        lastName: e.lastName,
        firstName: e.firstName,
        jobDesc: history.find((h) => h.effDate <= date)?.jobDesc ?? null,
      };
    });
}

const findSale = (transNo: string) => {
  const sale = headers.find((h) => h.transNo === transNo);
  if (!sale) throw new ApiError("Sale not found", 404);
  return sale;
};

// S4-DEV-07: a deleted sale keeps its lines and payments, but nothing on it can change
const assertSaleActive = (sale: Header, what: string) => {
  if (sale.deleted)
    throw new ApiError(
      `This sale was deleted. Restore it before ${what}.`,
      409,
      "SALE_INACTIVE",
    );
};

const findLine = (transNo: string, prodCode: string) => {
  const line = lines.find((l) => l.transNo === transNo && l.prodCode === prodCode);
  if (!line) throw new ApiError("Line not found", 404);
  return line;
};

// A product as it was priced on a date
const productOn = (prodCode: string, date: string): ProductOption => {
  const p = PRODUCTS.find((x) => x.prodCode === prodCode);
  if (!p) throw new ApiError("Product not found", 404);
  const priced = p.price !== null && p.since <= date;
  return {
    prodCode,
    description: p.description,
    unit: p.unit,
    unitPrice: priced ? p.price : null,
    priceDate: priced ? p.since : null,
  };
};

const toLine = (l: Line, date: string): SaleLine => {
  const product = productOn(l.prodCode, date);
  return {
    ...product,
    quantity: l.quantity,
    lineTotal: product.unitPrice === null ? null : round2(product.unitPrice * l.quantity),
    productDeleted: false,
  };
};

const linesOf = (h: Header) =>
  lines.filter((l) => l.transNo === h.transNo).map((l) => toLine(l, h.salesDate));

const toSale = (h: Header): ApiSale => {
  const mine = linesOf(h);
  const customer = CUSTOMERS.find((c) => c.custNo === h.custNo);
  const person = employees().find((e) => e.code === h.empNo);
  return {
    transNo: h.transNo,
    salesDate: h.salesDate,
    status: h.deleted ? "Inactive" : "Active",
    customer: customer ? { ...customer } : null,
    salesperson: person
      ? { empNo: person.code, lastName: person.lastName, firstName: person.firstName }
      : null,
    lineCount: mine.length,
    total: round2(mine.reduce((sum, l) => sum + (l.lineTotal ?? 0), 0)),
    unpricedLines: mine.filter((l) => l.unitPrice === null).length,
  };
};

const readQuantity = (text: string) => {
  const message = checkQuantity(text);
  if (message) fail({ quantity: message });
  return Number(text.trim());
};

const nextTransNo = () => {
  const max = headers.reduce((m, h) => Math.max(m, Number(h.transNo.slice(2))), 0);
  return `TR${String(max + 1).padStart(6, "0")}`;
};

const lineChange = (transNo: string, prodCode: string): LineChange => {
  const sale = findSale(transNo);
  return {
    ok: true,
    line: toLine(findLine(transNo, prodCode), sale.salesDate),
    sale: toSale(sale),
  };
};

// ---------- the demo "server" ----------
// Newest sales date first
export function demoList({
  query,
  status,
  page,
  pageSize,
}: { query: string } & Omit<SaleListParams, "search">): SaleListResponse {
  const term = query.trim().toLowerCase();
  const all = headers
    .map(toSale)
    .filter(
      (s) =>
        !term ||
        [
          s.transNo,
          s.salesDate,
          s.customer?.custName ?? "",
          s.salesperson ? personName(s.salesperson) : "",
        ].some((v) => v.toLowerCase().includes(term)),
    )
    .sort((a, b) => b.salesDate.localeCompare(a.salesDate) || b.transNo.localeCompare(a.transNo));
  const counts = {
    active: all.filter((s) => s.status === "Active").length,
    inactive: all.filter((s) => s.status === "Inactive").length,
    all: all.length,
  };
  const matches =
    status === "all"
      ? all
      : all.filter((s) => s.status === (status === "inactive" ? "Inactive" : "Active"));
  return {
    ok: true,
    sales: matches.slice((page - 1) * pageSize, page * pageSize),
    total: matches.length,
    counts,
    page,
    pageSize,
  };
}

export const demoNextNumber = () => ({ ok: true as const, transNo: nextTransNo() });

export const demoCustomers = (): { ok: true; customers: CustomerOption[] } => ({
  ok: true,
  customers: CUSTOMERS.map((c) => ({ ...c })),
});

export const demoSalespeople = (date: string) => ({ ok: true as const, salespeople: peopleOn(date) });

export function demoCreate({ salesDate, custNo, empNo }: SaleValues) {
  const errors: Record<string, string> = {};
  if (!salesDate) errors.salesDate = "Sales date is required.";
  else if (salesDate > today()) errors.salesDate = "Sales date cannot be in the future.";
  if (!CUSTOMERS.some((c) => c.custNo === custNo)) errors.custNo = "Customer is required.";
  if (!peopleOn(salesDate).some((p) => p.empNo === empNo)) errors.empNo = "Salesperson is required.";
  fail(errors);
  const header: Header = { transNo: nextTransNo(), salesDate, custNo, empNo };
  headers.push(header);
  return { ok: true as const, sale: toSale(header) };
}

export function demoGetSale(transNo: string) {
  const sale = findSale(transNo);
  return { ok: true as const, sale: toSale(sale), lines: linesOf(sale) };
}

export function demoProducts(transNo: string) {
  const { salesDate } = findSale(transNo);
  return { ok: true as const, products: PRODUCTS.map((p) => productOn(p.prodCode, salesDate)) };
}

export function demoAddLine(transNo: string, body: { prodCode: string; quantity: string }) {
  const sale = findSale(transNo);
  assertSaleActive(sale, "changing its lines");
  const { prodCode } = body;
  if (!prodCode) fail({ prodCode: "Product is required." });
  if (productOn(prodCode, sale.salesDate).unitPrice === null)
    fail({ prodCode: "This product has no price on the sales date." });
  if (lines.some((l) => l.transNo === transNo && l.prodCode === prodCode))
    throw new ApiError("This product is already on the sale.", 409);
  lines.push({ transNo, prodCode, quantity: readQuantity(body.quantity) });
  return lineChange(transNo, prodCode);
}

export function demoUpdateLine(transNo: string, prodCode: string, body: { quantity: string }) {
  assertSaleActive(findSale(transNo), "changing its lines");
  findLine(transNo, prodCode).quantity = readQuantity(body.quantity);
  return lineChange(transNo, prodCode);
}

export function demoRemoveLine(transNo: string, prodCode: string) {
  assertSaleActive(findSale(transNo), "changing its lines");
  const line = findLine(transNo, prodCode);
  lines = lines.filter((l) => l !== line);
  return { ok: true as const, sale: toSale(findSale(transNo)) };
}

// ---------- S4-DEV-07: soft delete and restore ----------
export function demoRemoveSale(transNo: string) {
  const sale = findSale(transNo);
  if (sale.deleted) throw new ApiError("This sale is already deleted.", 409, "ALREADY_DELETED");
  sale.deleted = true;
  return { ok: true as const, sale: toSale(sale) };
}

export function demoRestoreSale(transNo: string) {
  const sale = findSale(transNo);
  if (!sale.deleted) throw new ApiError("This sale is not deleted.", 409, "NOT_DELETED");
  sale.deleted = false;
  return { ok: true as const, sale: toSale(sale) };
}
// ---------- payments ----------
// [orNo, payDate, amount, transNo]. A sale can be paid in parts; the balance is the total minus them.
let payments: ApiPayment[] = (
  [
    ["OR000001", "2010-06-20", 1000, "TR000001"],
    ["OR000002", "2010-07-05", 240, "TR000002"],
    ["OR000003", "2010-07-10", 500, "TR000004"],
    ["OR000004", "2010-07-20", 300, "TR000004"],
  ] as const
).map(([orNo, payDate, amount, transNo]) => ({ orNo, payDate, amount, transNo }));

const cents = (n: number) => Math.round(n * 100);

function summaryOf(transNo: string): PaymentSummary {
  const total = toSale(findSale(transNo)).total;
  const mine = payments.filter((p) => p.transNo === transNo);
  const paid = mine.reduce((sum, p) => sum + cents(p.amount), 0);
  return {
    total,
    amountPaid: paid / 100,
    balanceDue: (cents(total) - paid) / 100,
    paymentCount: mine.length,
  };
}

export function demoGetPayments(transNo: string): PaymentsResponse {
  const sale = findSale(transNo);
  const mine = payments
    .filter((p) => p.transNo === transNo)
    .sort((a, b) => a.payDate.localeCompare(b.payDate) || a.orNo.localeCompare(b.orNo));
  return { ok: true, sale: toSale(sale), payments: mine, summary: summaryOf(transNo) };
}

// Same rules as the server: a real date that is not in the future, an amount above 0 with at most
// 2 decimals, never more than the balance due, and nothing at all once the sale is paid.
export function demoRecordPayment(
  transNo: string,
  body: { payDate: string; amount: string },
): PaymentChange {
  const sale = findSale(transNo);
  assertSaleActive(sale, "recording a payment");
  const errors: Record<string, string> = {};
  if (!body.payDate) errors.payDate = "Payment date is required.";
  else if (Number.isNaN(Date.parse(body.payDate))) errors.payDate = "Payment date is not a valid date.";
  else if (body.payDate > today()) errors.payDate = "Payment date cannot be in the future.";
  const amountProblem = body.amount.trim() === "" ? "Amount is required." : checkAmount(body.amount);
  if (amountProblem) errors.amount = amountProblem;
  fail(errors);

  const { total, balanceDue } = summaryOf(transNo);
  if (balanceDue <= 0) {
    const message =
      total === 0
        ? "This sale has no priced lines yet, so there is nothing to pay."
        : "This sale is already fully paid.";
    throw new ApiError(message, 409, "NOTHING_DUE", { amount: message });
  }
  if (cents(Number(body.amount)) > cents(balanceDue)) {
    const message = `Amount is more than the balance due of ${balanceDue.toFixed(2)}.`;
    throw new ApiError(message, 400, "OVERPAYMENT", { amount: message });
  }
  const max = payments.reduce((m, p) => Math.max(m, Number(p.orNo.slice(2))), 0);
  const payment: ApiPayment = {
    orNo: `OR${String(max + 1).padStart(6, "0")}`,
    payDate: body.payDate,
    amount: Number(body.amount),
    transNo,
  };
  payments = [...payments, payment];
  return { ok: true, payment, sale: toSale(sale), summary: summaryOf(transNo) };
}

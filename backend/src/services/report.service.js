import * as reports from '../repositories/report.repository.js';
import * as jobHistory from './jobhistory.service.js';
import { HttpError } from '../utils/httpError.js';

// S4-DEV-04: the printable reports, part 1. Each report has its OWN right (REPORTS module), checked on
// the route; the list of reports a person sees is filtered by the same rights.
// A report answers with everything the screen needs to print it: title, when it was made, the
// columns, the rows and the filters used. The browser prints it (Print / Save as PDF), so the server
// needs no PDF library.
export const CATALOGUE = [
  { code: 'product-master-list', right: 'REPORT_PRODUCT_MASTER_LIST', title: 'Product Master List' },
  { code: 'active-employees', right: 'REPORT_ACTIVE_EMPLOYEES', title: 'Active Employees' },
  { code: 'all-employees', right: 'REPORT_ALL_EMPLOYEES', title: 'All Employees' },
  { code: 'employee-job-history', right: 'REPORT_EMPLOYEE_JOB_HISTORY', title: 'Employee Job History' },
];

const col = (key, label, type = 'text') => ({ key, label, type });

const COLUMNS = {
  'product-master-list': [
    col('prodCode', 'Product code'), col('description', 'Description'), col('unit', 'Unit'),
    col('status', 'Status'), col('unitPrice', 'Current price', 'money'), col('priceEffectiveDate', 'Price since', 'date'),
  ],
  employees: [
    col('empNo', 'Emp no.'), col('lastName', 'Last name'), col('firstName', 'First name'), col('gender', 'Gender'),
    col('birthDate', 'Birth date', 'date'), col('hireDate', 'Hire date', 'date'),
    col('jobDesc', 'Job'), col('deptName', 'Department'),
  ],
};

const envelope = (entry, { columns, items, total, filters, truncated, extra }) => ({
  code: entry.code,
  title: entry.title,
  generatedAt: new Date().toISOString(),
  filters,
  columns,
  rows: items,
  total,
  truncated: Boolean(truncated),
  ...extra,
});
const entryOf = (code) => CATALOGUE.find((c) => c.code === code);

// Which reports this person may open. Superadmin: all four. The rights are read from the database.
export async function catalogue(viewer, hasRight) {
  const allowed = [];
  for (const entry of CATALOGUE) {
    if (viewer.role === 'superadmin' || (await hasRight(entry.right))) {
      allowed.push({ code: entry.code, title: entry.title, path: `/api/reports/${entry.code}` });
    }
  }
  return allowed;
}

export async function productMasterList(rawQuery = {}) {
  const raw = rawQuery.status;
  const status = raw === undefined || raw === '' ? 'active' : typeof raw === 'string' ? raw.toLowerCase() : '';
  if (!['active', 'inactive', 'all'].includes(status)) {
    throw new HttpError(400, 'Check the filters.', { errors: { status: 'Use active, inactive or all.' } });
  }
  const { items, truncated } = await reports.productMasterList({ status });
  return envelope(entryOf('product-master-list'), {
    columns: COLUMNS['product-master-list'], items, total: items.length, truncated, filters: { status },
  });
}

export async function activeEmployees() {
  const { items, truncated } = await reports.employees({ scope: 'active' });
  return envelope(entryOf('active-employees'), {
    columns: COLUMNS.employees, items, total: items.length, truncated, filters: {},
  });
}

export async function allEmployees() {
  const { items, truncated } = await reports.employees({ scope: 'all' });
  const counts = { Active: 0, Upcoming: 0, Separated: 0 };
  for (const item of items) counts[item.status] += 1;
  return envelope(entryOf('all-employees'), {
    columns: [...COLUMNS.employees.slice(0, 6), col('sepDate', 'Separation date', 'date'), col('status', 'Status'),
      ...COLUMNS.employees.slice(6)],
    items, total: items.length, truncated, filters: {}, extra: { counts },
  });
}

export async function employeeJobHistory(viewer, query = {}) {
  const { items, truncated, filters, extraColumns, extra } = await jobHistory.reportRows(viewer, query);
  const columns = [
    col('empNo', 'Emp no.'), col('employee', 'Employee'), col('jobDesc', 'Job'), col('deptName', 'Department'),
    col('effDate', 'From', 'date'), col('endDate', 'Until', 'date'), col('state', 'Status'),
  ];
  columns.push(...extraColumns);
  return envelope(entryOf('employee-job-history'), {
    columns, items, total: items.length, truncated, filters, extra,
  });
}

import * as employees from '../repositories/employee.repository.js';
import * as histories from '../repositories/jobhistory.repository.js';
import * as rightsRepo from '../repositories/rights.repository.js';
import { addStamps } from './stamp.service.js';
import { parseEmpNo, todayText } from './employee.service.js';
import { HttpError } from '../utils/httpError.js';

// S3-DEV-07: the employee profile = the person, how long they have worked here, and a job TIMELINE
// built from job history (promotions and transfers, oldest first).
//
// Who sees what:
//   - the profile itself: any Human Resources right (same as the employee screen), or superadmin
//   - the timeline (it lists jobs, departments and SALARIES): only JOB_HISTORY_VIEW, or superadmin.
//     Without it `timeline` is null and `timelineVisible` is false, and no salary is in the answer.

const canSeeTimeline = async (viewer) =>
  viewer?.role === 'superadmin' || (await rightsRepo.userHasAnyRight(viewer.id, ['JOB_HISTORY_VIEW']));

const money = (n) => Math.round(n * 100) / 100;

// 'YYYY-MM-DD' of the day before another 'YYYY-MM-DD' (calendar days, no time zone involved)
function dayBefore(text) {
  const d = new Date(`${text}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Whole years and months between two 'YYYY-MM-DD' days (a month counts once its day has come)
function span(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  return { years: Math.floor(months / 12), months: months % 12 };
}

// Time at the company: from the hire date to the separation date, or to today while still working
// (a separation planned for later does not stop the clock yet). null before the first day.
function tenureOf(employee, today) {
  if (!employee.hireDate || employee.hireDate > today) return null;
  const end = employee.sepDate && employee.sepDate <= today ? employee.sepDate : today;
  return span(employee.hireDate, end);
}

// What changed compared with the row before it
function changeOf(previous, row) {
  if (!previous) return 'Start';
  const job = previous.jobCode !== row.jobCode;
  const dept = previous.deptCode !== row.deptCode;
  if (job && dept) return 'Job change and transfer';
  if (job) return 'Job change';
  if (dept) return 'Transfer';
  return previous.salary === row.salary ? 'No change' : 'Salary change';
}

// rows: newest first from the repository (state Upcoming / Current / Past, salary included)
function buildTimeline(rows, employee) {
  const oldestFirst = [...rows].reverse();
  return oldestFirst.map((row, i) => {
    const previous = oldestFirst[i - 1] ?? null;
    const next = oldestFirst[i + 1] ?? null;
    return {
      code: row.code,
      jobCode: row.jobCode,
      jobDesc: row.jobDesc,
      deptCode: row.deptCode,
      deptName: row.deptName,
      startDate: row.effDate,
      // inclusive last day: the day before the next change; the final row ends when the person left
      endDate: next ? dayBefore(next.effDate) : (employee.sepDate ?? null),
      state: row.state,
      change: changeOf(previous, row),
      salary: row.salary,
      salaryChange: previous && previous.salary !== null && row.salary !== null ? money(row.salary - previous.salary) : null,
    };
  });
}

// GET /api/employees/:empNo/profile
export async function get(rawEmpNo, viewer) {
  const empNo = parseEmpNo(rawEmpNo);
  const employee = await employees.findByEmpNo(empNo);
  if (!employee) throw new HttpError(404, 'Employee not found');

  const timelineVisible = await canSeeTimeline(viewer);
  let timeline = null;
  if (timelineVisible) {
    const rows = await histories.listByEmployee(empNo, { withSalary: true });
    timeline = await addStamps(buildTimeline(rows, employee), 'jobhistory', (t) => `${empNo}|${t.jobCode}|${t.startDate}`, viewer);
  }

  const [withStamp] = await addStamps([employee], 'employee', (e) => e.empNo, viewer);
  return { ...withStamp, tenure: tenureOf(employee, todayText()), timelineVisible, timeline };
}

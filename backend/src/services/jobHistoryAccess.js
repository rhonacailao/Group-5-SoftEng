import * as rightsRepo from '../repositories/rights.repository.js';

// S3-DEV-08: THE one place that decides who may see job history and salaries.
//
//   JOB_HISTORY_VIEW (the "View Job History" right) or superadmin  ->  may see
//   everybody else (admin, user, and every other right including JOB_HISTORY_ADD / EDIT / DELETE) -> may not
//
// Being an admin gives no rights, and the right to ADD, EDIT or DELETE a record is not the right to
// read job history. The database is asked on every request, so taking the right away works at once.
// Every place that shows a job, department, date or salary from job history must call this, never
// re-decide it on its own. (test/jobHistoryVisibility.test.js fails if salary shows up anywhere else.)
export const VIEW_JOB_HISTORY = 'JOB_HISTORY_VIEW';

export async function canViewJobHistory(viewer) {
  if (!viewer) return false;
  if (viewer.role === 'superadmin') return true;
  return rightsRepo.userHasAnyRight(viewer.id, [VIEW_JOB_HISTORY]);
}

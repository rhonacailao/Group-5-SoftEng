# [S2-SM-03] Sprint 2 Mid-Sprint Check Notes: Week 3

**Project:** HOPE, Inc. ERP
**Sprint:** 3 
**Coverage:** Week 5 (Days 1–5)
**Modules:** Department & Job Management and Employee Management & Job History

---

## 1. Snapshot

| Metric | Value |
|---|---|
| Merged PRs | 21 of 30 (70%) *(12 Week 5 tasks + 9 Week 6 tasks merged early)* |
| Sprint time elapsed | 5 of 10 days (50%) |
| Week 5 tasks merged | 12 of 15 due (80%) |
| Open impediments | 2 (1 High, 1 Medium) |
| Overall status | **At risk (QA bottleneck)** | 

---

## 2. Week 5 Task Status (and Early Week 6 Progress)

| Task ID | Task | Role | Due | Status | Notes |
|---|---|---|---|---|---|
| S3-SM-01 | Sprint 3 planning notes and board | Scrum Master | 1 | Merged | |
| S3-DEV-01 | Department list and CRUD | Developer | 2 | Merged | |
| S3-DBA-01 | Views/queries: employee current job and department | DB Admin | 2 | Merged | |
| S3-UIX-01 | Wireframes: department and job screens | UI/UX Designer | 2 | Merged | |
| S3-DEV-02 | Job list and CRUD | Developer | 3 | Merged | |
| S3-TST-01 | Test cases: department and job | Tester | 3 | Not started | Overdue; Department and Job CRUD are already merged |
| S3-UIX-02 | Wireframes: employee and profile screens | UI/UX Designer | 3 | Merged | |
| S3-SM-02 | Re-prioritize any Sprint 2 carryover | Scrum Master | 3 | Merged | Zero carryover from Sprint 2 |
| S3-DEV-03 | Employee list with search and filter | Developer | 4 | Merged | |
| S3-DBA-02 | Job history validation (no duplicate effective dates) | DB Admin | 4 | Merged | |
| S3-UIX-03 | Job timeline component design | UI/UX Designer | 4 | Merged | |
| S3-DEV-04 | Employee create and edit form | Developer | 5 | Merged | |
| S3-DBA-03 | Link `app_user.empno` to employee | DB Admin | 5 | Merged | |
| S3-TST-02 | Test cases: employee | Tester | 5 | Not started | Overdue; Employee CRUD is already merged |
| S3-UIX-04 | Hi-fi mockups and handoff notes | UI/UX Designer | 5 | Merged | |
| S3-SM-03 | Mid-sprint check and impediment log | Scrum Master | 5 | In progress | This document |
| S3-DEV-05 | Employee soft delete/restore and separation date *(Week 6)* | Developer | 6 | Merged | Completed ahead of schedule |
| S3-DBA-04 | Verify child-record delete checks for employee, department, job *(Week 6)* | DB Admin | 6 | Merged | Completed ahead of schedule |
| S3-DEV-06 | Job history: add, edit and delete promotion or transfer (effective date, salary) *(Week 6)* | Developer | 7 | Merged | Completed ahead of schedule |
| S3-DBA-05 | HR demo data *(Week 6)* | DB Admin | 7 | Merged | Completed ahead of schedule |
| S3-DEV-07 | Employee profile with job timeline *(Week 6)* | Developer | 8 | Merged | Completed ahead of schedule |
| S3-DEV-08 | Restrict job history and salary visibility with the View Job History right *(Week 6)* | Developer | 9 | Merged | Completed ahead of schedule |
| S3-DBA-06 | Indexes and backup/restore script *(Week 6)* | DB Admin | 9 | Merged | Completed ahead of schedule |
| S3-UIX-05 | Usability review of built screens *(Week 6)* | UI/UX Designer | 9 | Merged | Completed ahead of schedule |

---

## 3. Check Notes

**Went well**
- **100% completion across Developer, DB Admin, and UI/UX roles:** All 8 Developer PRs (`S3-DEV-01` to `S3-DEV-08`), all 6 DB Admin PRs (`S3-DBA-01` to `S3-DBA-06`), and all 5 UI/UX Designer PRs (`S3-UIX-01` to `S3-UIX-05`) are completely merged ahead of schedule—putting overall team PR completion at **70% (21/30)** by Day 5.
- **Sprint 2 retrospective improvements applied:** Early PR submissions and rapid reviews allowed core features, database constraints, demo data, and usability reviews to finish well before Week 6.
- **Scrum Master tracking on pace:** Planning (`S3-SM-01`) and carryover triage (`S3-SM-02`) were merged on schedule.

**Needs attention**
- **Severe QA backlog (`0 of 6` merged):** None of the Tester tasks (`S3-TST-01` through `S3-TST-06`) have been started yet. Because all feature PRs, demo data (`S3-DBA-05`), and built screens are already merged, QA can execute test case authoring and test runs immediately without waiting on development dependencies.
- **Continuous bug-fix verification:** Per Sprint 2 retrospective Action Item #1, the Tester and Developer must verify any bugs uncovered during Week 6 continuously as fixes land rather than bundling verification on Day 9.

### Actions

| # | Action | Owner (suggested) | Due |
|---|---|---|---|
| 1 | Sync with Tester to unblock and immediately start overdue Week 5 test cases (`S3-TST-01`, `S3-TST-02`) | Scrum Master & Tester | Day 6 |
| 2 | Begin Week 6 test execution (`S3-TST-03` to `S3-TST-06`) using merged HR demo data (`S3-DBA-05`) and log bugs incrementally | Tester | Days 6–8 |
| 3 | Stand by for rapid bug-fix PRs and continuous verification as QA reports issues | Developer | Days 6–9 |

---

## 4. Impediment Log

| ID | Impediment | Category | Affected tasks | Impact | Severity | Mitigation / next action |
|---|---|---|---|---|---|---|
| IMP-01 | **Zero QA Progress at Mid-Sprint:** All 6 Tester tasks remain `Not started` at Day 5, including 2 overdue Week 5 test case PRs (`S3-TST-01`, `S3-TST-02`). | Resource / Execution Velocity | `S3-TST-01`, `S3-TST-02`, `S3-TST-03`, `S3-TST-04`, `S3-TST-05`, `S3-TST-06` | Compresses all test case writing, permission testing, regression testing, and bug verification into Week 6 (1.2 PRs/day needed from Tester alone). | High | Conduct immediate Day 6 check-in with Tester; prioritize merging `S3-TST-01` and `S3-TST-02` by Day 6–7 and parallelize test execution since all DEV/DBA builds are ready. |
| IMP-02 | **Compressed Bug-Fix & Verification Window:** Because feature development finished early while testing has not started, any defects discovered late in Week 6 risk clustering on Days 8–9 (repeating Sprint 2's late-sprint bottleneck). | Quality Assurance / Schedule | `S3-TST-06`, Developer bug-fix PRs | Leaves minimal buffer before Sprint 3 Review on Day 10 if major permission or effective-date bugs surface late. | Medium | Enforce Sprint 2 retro action #1: test modules incrementally (Department/Job → Employee → Job History/Permissions) and patch/verify bugs daily rather than waiting until Day 9. |
---

## 5. Next Check-in

- **Daily sync:** Every day starting Day 6 to monitor daily QA PR submissions (`S3-TST-01` to `S3-TST-06`).
- **QA & bug-triage check:** Day 7 (confirm `S3-TST-01`, `S3-TST-02`, and `S3-TST-03` are merged and initial test runs are underway).
- **Velocity & burndown update:** Day 8 (`S3-SM-04`).
- **Sprint 3 review and retrospective:** Day 10 (`S3-SM-05`).
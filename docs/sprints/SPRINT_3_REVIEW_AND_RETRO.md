# Sprint 3 Review and Retrospective

**Project:** HOPE, Inc. ERP
**Sprint:** 3 of 4 (Weeks 5–6)
**Date of session:** December 6, 2026
**Facilitator:** @rhonacailao (Scrum Master)
**Attendees:** @bearbau (UI/UX Developer), @IanCarloArimas (Tester), @karlamaemori (DB Admin), @RebEmnacin (Backend Developer)
**Related task:** S3-SM-05

---

## 1. Sprint Goal

Deliver the core HR and organization modules for Sprint 3—Department & Job Management (Module 4) and Employee Management & Job History (Module 5)—including CRUD workflows, validation rules, child-record delete protection, employee profiles with job timelines, effective-dated job history without duplicate effective dates, salary and job history permission controls, database views/indexes/backup-restore scripts, UI/UX designs and usability review, and full QA test/regression/bug-fix verification.

**Result:** Goal met. All planned Sprint 3 tasks were completed and merged within the sprint.

---

## 2. Sprint Review

### 2.1 Progress: planned vs. merged PRs

| Role | Planned PRs | Merged PRs | % Done |
|------|:-----------:|:----------:|:------:|
| Developer | 8 | 8 | 100% |
| DB Admin | 6 | 6 | 100% |
| Tester | 6 | 6 | 100% |
| UI/UX Designer | 5 | 5 | 100% |
| Scrum Master | 5 | 5 | 100% |
| **Team total** | **30** | **30** | **100%** |

### 2.2 Deliverables by role

**Developer (8/8)**
- S3-DEV-01: Department list and CRUD
- S3-DEV-02: Job list and CRUD
- S3-DEV-03: Employee list with search and filter
- S3-DEV-04: Employee create and edit form
- S3-DEV-05: Employee soft delete/restore and separation date
- S3-DEV-06: Job history: add, edit and delete promotion or transfer
- S3-DEV-07: Employee profile with job timeline
- S3-DEV-08: Restrict job history and salary visibility with the View Job History right

**DB Admin (6/6)**
- S3-DBA-01: Views/queries: employee current job and department
- S3-DBA-02: Job history validation (no duplicate effective dates)
- S3-DBA-03: Link app_user.empno to employee
- S3-DBA-04: Verify child-record delete checks for employee, department, job
- S3-DBA-05: HR demo data
- S3-DBA-06: Indexes and backup/restore script

**Tester (6/6)**
- S3-TST-01: Test cases: department and job
- S3-TST-02: Test cases: employee
- S3-TST-03: Test cases: job history and salary
- S3-TST-04: Test cases: salary visibility and HR permissions
- S3-TST-05: Regression test of Sprints 1–2
- S3-TST-06: Bug reports and fix verification

**UI/UX Designer (5/5)**
- S3-UIX-01: Wireframes: department and job screens
- S3-UIX-02: Wireframes: employee and profile screens
- S3-UIX-03: Job timeline component design
- S3-UIX-04: Hi-fi mockups and handoff notes
- S3-UIX-05: Usability review of built screens

**Scrum Master (5/5)**
- S3-SM-01: Sprint 3 planning notes and board
- S3-SM-02: Re-prioritize any Sprint 2 carryover
- S3-SM-03: Mid-sprint check and impediment log
- S3-SM-04: Update velocity and burndown
- S3-SM-05: Sprint 3 review and retrospective report

### 2.3 Demo results

| Deliverable | Status | Notes |
|-------------|:------:|-------|
| Department & Job CRUD and delete checks | Done | Department and Job workflows, validation rules, and child-record delete protection completed |
| Employee CRUD, soft delete/restore & separation date | Done | Search, filter, create/edit, soft delete/restore, separation handling, and `app_user.empno` linkage verified |
| Job history & employee profile timeline | Done | Promotion/transfer add/edit/delete, no duplicate effective dates, and timeline view completed |
| Salary & job history permission controls | Done | Restricted behind View Job History / HR permission checks |
| Database views, demo data, indexes & backup/restore | Done | Current job/department views, HR seed data, indexes, and backup/restore scripts verified |
| Wireframes, job timeline UI, mockups & usability review | Done | All UI/UX deliverables and usability review completed |
| QA test suites, Sprints 1–2 regression & bug fixes | Done | All test cases, regression checks, and bug fix verifications completed

### 2.4 Carryover to Sprint 4

None. All 30 planned Sprint 3 PRs were merged. Open items moving forward are process action items from the retrospective (see Section 4), not unfinished sprint work.

---

## 3. Retrospective

### What went well
- **Rapid build and design execution ahead of schedule:** Developer (8/8), DB Admin (6/6), and UI/UX Designer (5/5) completed and merged all 19 of their build/design PRs early—with many Week 6 deliverables already merged by mid-sprint.
- **Strong early velocity:** The team maintained a brisk pace across the sprint (reaching 21/30 PRs merged by mid-sprint/Day 7), keeping overall sprint delivery on track.
- **All 30 tasks finished on time:** Every planned PR across all five roles was completed within Sprint 3 with zero carryover into Sprint 4.

### What didn't go well
- **QA test authoring and execution started late:** All 6 Tester tasks (`S3-TST-01` through `S3-TST-06`) remained unstarted at the mid-sprint mark (`S3-TST-01` and `S3-TST-02` slipped past their due dates while feature PRs were already landing), creating a concentrated Week 6 testing push.

### Key takeaways
- Parallelizing test case drafting (`TST-01` / `TST-02`) alongside wireframes and early CRUD PRs—rather than starting QA after build PRs merge—prevents late-sprint QA compression.
- Because DEV, DBA, and UI/UX finished early, having QA tests ready earlier lets the team catch edge cases in job history, permissions, and child-record constraints even sooner.
- Keeping Scrum Master check-in, velocity, and risk register updates merged right on their scheduled days keeps sprint visibility crisp heading into the final sprint (Sprint 4).

---

## 4. Action Items for Sprint 4

| # | Action | Owner | Due |
|---|--------|-------|-----|
| 1 | **Start test case authoring early in parallel with design/early CRUD.** Draft test cases as features and wireframes land so QA stays aligned with development throughout Sprint 4. | Tester | Sprint 4, Days 2–4 |
| 2 | **Keep Scrum Master tracking and risk updates on schedule.** Merge planning, mid-sprint check, velocity/risk register, and review/retro PRs on their scheduled sprint days. | Scrum Master | Sprint 4, ongoing (Days 1–10) |
| 3 | **Maintain rapid defect triage and fix verification.** Address and re-verify any bugs found during testing immediately so Sprint 4 closes cleanly with zero carryover. | Tester, Developer, and DB Admin | Sprint 4, Days 6–9 |

---

## 5. Summary

Sprint 3 delivered Module 4 (Department & Job Management) and Module 5 (Employee Management & Job History) on schedule, with all 30 of 30 planned PRs merged and zero carryover into Sprint 4. Engineering, database, and UI/UX work moved rapidly ahead of schedule, while the team identified starting QA test authoring earlier and keeping reporting milestones right on cadence as key improvements for the final sprint.
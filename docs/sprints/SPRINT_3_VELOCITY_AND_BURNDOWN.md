# [S2-SM-04] Sprint 2 Velocity & Burndown Analysis (Day 10)

**Project:** HOPE, Inc. ERP  
**Sprint:** 3 of 4 (Weeks 5–6: Department & Job Management and Employee Management & Job History)
**Reporting Point:** Day 7  
**Facilitator:** Scrum Master  

---

## 1. Sprint 2 Snapshot (Day 7)

| Metric | Value |
| :--- | :--- |
| **Merged PRs** | 21 of 30 (70%) |
| **Sprint Time Elapsed** | 7 of 10 days (70%) |
| **Tasks In Progress** | 2 |
| **Tasks Not Started / At Risk** | 8 (`S3-TST-01` to `S3-TST-04`) |
| **Overall Sprint Status** | **At Risk (70% PRs Merged; QA Backlog at 0/6)** |

---

## 2. Team Velocity Analysis

### Overall Team Velocity
| Measure | Value |
| :--- | :--- |
| **Planned pace** | 3.0 PRs/day (30 PRs over 10 days) |
| **Actual pace, Week 5 (Days 1–5)** | 2.4 PRs/day (12 PRs merged) |
| **Actual pace so far, Week 6 (Days 6–7)** | 4.5 PRs/day (9 PRs merged across Days 6–7) |
| **Overall Sprint 3 actual pace (Days 1–7)** | 3.0 PRs/day (21 PRs merged over 7 days) |
| **Sprint 3 completion vs. plan** | 70% (21 of 30 PRs merged) |
| **PRs remaining on Day 7** | 9 (`S3-TST-01` to `S3-TST-06`, `S3-SM-03`, `S3-SM-04`, `S3-SM-05`) |
| **Pace needed to finish (Days 8–10)** | 3.0 PRs/day (9 PRs over 3 remaining days to achieve 100%) |

### Velocity by Role (Day 7 Standing)
| Role | Planned | Merged | Remaining | Completion % | Role Minimum | Target | Status vs. Minimum |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Developer** | 8 | 8 | 0 | 100% | 5 | 8 | **Target Met (8/8)** |
| **DB Admin** | 6 | 6 | 0 | 100% | 4 | 6 | **Target Met (6/6)** |
| **UI/UX Designer** | 5 | 5 | 0 | 100% | 3 | 5 | **Target Met (5/5)** |
| **Tester** | 6 | 0 | 6 | 0% | 4 | 6 | **Below Minimum (0/4)** |
| **Scrum Master** | 5 | 2 | 3 | 40% | 3 | 5 | **Below Minimum (2/3)** |
| **Team Total** | **30** | **21** | **9** | **70%** | — | **30** | **DEV, DBA & UI/UX at 100%; TST & SM pending** |

### Velocity Observations
- **100% Delivery Across Build & Design Roles:** Developer (8/8), DB Admin (6/6), and UI/UX Designer (5/5) have completed and merged all 19 of their Sprint 3 PRs ahead of schedule, including Week 6 tasks such as job history visibility restrictions (`S3-DEV-08`), indexes/backup scripts (`S3-DBA-06`), and usability review (`S3-UIX-05`).
- **Exact Match to Planned Pace:** At 21 merged PRs by Day 7, overall team velocity sits right at **3.0 PRs/day**, matching the ideal burndown line.
- **QA Backlog Is the Primary Bottleneck:** All 6 Tester tasks (`S3-TST-01` through `S3-TST-06`) remain unmerged on Day 7, leaving 6 test/QA PRs to complete before sprint close.
- **Scrum Master Catch-Up Needed:** Two Scrum Master PRs (`S3-SM-01`, `S3-SM-02`) are merged; `S3-SM-03` (mid-sprint notes) is pending merge, `S3-SM-04` is underway today (Day 7), and `S3-SM-05` is scheduled for Day 10.

---

## 3. Sprint 2 Burndown Chart & Tracking

### Burndown Progression Table (PRs Remaining)
*Note: Ideal burndown burns 3.0 PRs/day from 30 down to 0. Actual daily figures reflect the Week 3 midpoint (10 merged by Day 5) and rapid Week 4 task completion through Day 10.*

| Sprint Day | Week | Ideal Remaining PRs | Actual Remaining PRs | Cumulative Merged | Key Milestones & Notes |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **Day 0** | — | 30.0 | 30 | 0 | Sprint 2 kickoff; 0 carryover from Sprint 1 |
| **Day 1** | Wk 3 | 27.0 | 2* | **27** | **3** | **90%** | — | **30** | **All roles at or above minimum** |9 | 1 | `S2-SM-01` merged; slow start due to Nov 16–18 breaks |
| **Day 2** | Wk 3 | 24.0 | 28 | 2 | Early customer list/DB views started |
| **Day 3** | Wk 3 | 21.0 | 26 | 4 | Customer CRUD & wireframes underway |
| **Day 4** | Wk 3 | 18.0 | 23 | 7 | Soft delete & price query PRs merging |
| **Day 5** | Wk 3 | **15.0** | **20** | **10** | Mid-sprint checkpoint (`S2-SM-03`); 5 PRs behind ideal pace |
| **Day 6** | Wk 4 | 12.0 | 17 | 13 | Week 3 carryover cleared; Week 4 tasks underway |
| **Day 7** | Wk 4 | 9.0 | 12 | 18 | Product CRUD, demo data, and soft-delete tests merged |
| **Day 8** | Wk 4 | 6.0 | 8 | 22 | Price history (`S2-DEV-07`) & permission tests (`S2-TST-04`) merged |
| **Day 9** | Wk 4 | 3.0 | 3 | 27 | Current-price display, index tuning, regression test & UI review merged |
| **Day 10** | Wk 4 | **0.0** | **3** *(Target: 0)* | **27** *(Target: 30)* | **Current Day:** `S2-SM-04` in progress; `S2-TST-06` & `S2-SM-05` remaining |

### Visual Burndown Chart (Remaining PRs vs. Sprint Day)

```text
PRs Remaining
30 | * (Ideal)
   |   \
27 |     *   # (Day 1: 29)
   |       \
24 |         *   # (Day 2: 26)
   |           \
21 |             *   # (Day 3: 23)
   |               \
18 |                 *   # (Day 4: 20)
   |                   \   # (Day 5: 18)
15 |                     *
   |                       \   # (Day 6: 16)
12 |                         *
   |                           \
 9 |                             *---# (Day 7 Actual: 9 | Ideal: 9)
   |                                   \
 6 |                                     * (Day 8 Target: 6)
   |                                       \
 3 |                                         * (Day 9 Target: 3)
   |                                           \
 0 +---------------------------------------------* (Day 10 Target: 0)
     D0  D1  D2  D3  D4  D5  D6  D7  D8  D9  D10

Legend:  * = Ideal Burndown (3.0 PRs/day)   |   # = Actual Remaining PRs (through Day 7)
```

---

## 4. Remaining Sprint Action Plan (Days 7–10)

To bring the remaining burndown from **8 PRs to 0 PRs** before the Sprint 3 deadline:
1. **Merge Scrum Master Reporting PRs (`S3-SM-03`, `S3-SM-04`)**: Finalize and merge the mid-sprint check notes and this Day 7 velocity/burndown report, bringing Scrum Master to 4/5 PRs (above the 3-PR minimum).
2. **Clear Overdue & Core QA Test Cases (`S3-TST-01`, `S3-TST-02`, `S3-TST-03`)**: Tester to prioritize test cases for Department/Job, Employee, and Job History against the already-merged features and HR demo data (`S3-DBA-05`).
3. **Complete Permissions, Regression & Bug Verification (`S3-TST-04`, `S3-TST-05`, `S3-TST-06`)**: Execute salary/HR permission checks, Sprints 1–2 regression tests, and continuous bug-fix verification with the Developer on Days 8–9.
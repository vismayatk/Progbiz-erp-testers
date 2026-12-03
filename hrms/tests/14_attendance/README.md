# Attendance automation suite (`hrms/tests/14_attendance`)

Playwright + JavaScript (CommonJS), Page Object Model. The suite is built on the existing HRMS harness: `BasePage`, `hrms/playwright.config.js`, the global-setup login (`hrms/.auth/state.json`), the evidence reporter and `data/naming.js`.

Every route, locator, message and expected value was checked against **hrms-test.progbiz.in** (company `pbhrms`) on **22 Oct 2026**. Anything that has not been confirmed on screen is marked **INFERRED** in the code and in the table below.

**The suite never creates attendance.** The Test Data Generator (`/attendance-test-data`) is a QA utility for adding data, not part of the attendance module, so the suite neither tests it nor uses it. Attendance checks are read-only against days that already exist for the dedicated employee.

## Files

| File | Role |
|---|---|
| `pages/attendance/AttendancePage.js` | Attendance register `/attendance-log`: filter panel `#filterContent`, grid, Session Details dialog |
| `pages/attendance/DailyRegisterPage.js` | Reports › Attendance `/attendance-report-pack`: Daily Register, filter off-canvas, Export |
| `pages/attendance/AttendanceRegularizationPage.js` | `/regularization` with the current layout ("Add New" form, request grid, row actions) |
| `pages/attendance/ShiftRulesPage.js` | Shifts & Rules list `/shifts` and the 8-tab shift form `/shift`, `/shift/<id>` |
| `pages/attendance/RosterPage.js` | Shift Roster `/shift-roster`: Assign / Edit / Delete, field errors, overlap popup |
| `pages/attendance/LateEarlyRequestsPage.js`, `OvertimeQueuePage.js` | Late In / Early Out request form; Add Overtime dialog |
| `pages/attendance/GeofencePage.js` | Geofences list `/geofences` and form `/geofence`: field errors, delete, filters |
| `pages/attendance/ReportPackPage.js` | All 8 reports in the Report Pack: report switch, Month/Year/From/To/Punch Source filters, rows as objects |
| `pages/attendance/AttendanceTimesheetPage.js` | Timesheet `/timesheet`: filters, row by employee and date |
| `pages/ess/EssAttendancePage.js` | My Workspace › Attendance tabs (Dashboard, Requests, Calendar, History, Device Data) for the signed-in user |
| `data/shiftData.js` | Shift specs, invalid cases with exact refusal texts, roster weeks and messages |
| `pages/attendance/ReprocessPage.js` | Reprocess Attendance `/attendance-reprocess`: validation, one-employee preview, history |
| `pages/attendance/gridHelpers.js` | Reads grid cells by column header, never by position |
| `pages/BasePage.js` | One addition only: `openAndWaitFor(locator)`, which navigates and then waits for something visible on the page instead of sleeping |
| `fixtures/attendanceFixtures.js` | `ownedShifts`, `ownedAssignments` and `ownedGeofences` delete the shifts, roster rows and geofences a test created, pass or fail |
| `data/attendanceData.js` | Employee, shifts, known data ranges, exact UI messages, column headers |
| `flows/attendanceDates.js` | Date formats used by each grid, and "today" in the business timezone (no dependence on the machine's timezone) |
| `tests/14_attendance/*.spec.js` | Scenarios (the coverage matrix below lists them) |

The older `RegularizationPage.js` and `AttendanceReportPackPage.js` describe a previous layout. They are left unchanged so that `03_attendance/interactions.spec.js` keeps its current behaviour.

## How data is created and cleaned up

- **Shifts.** Each created shift is named `PWATT <KEY> <RUN_ID>` and deleted in teardown by `ownedShifts`. The app allows this because these shifts are never put on the roster.
- **Roster.** Rows are created only at **Employee** scope, for the dedicated employee, in a future week owned by the test (Jan 2027). They are deleted in teardown while still *Upcoming*. Before a test starts, a leftover with the same employee, shift and start date is deleted first.
- **Geofences.** Each created location has a run-unique name and is deleted in teardown by `ownedGeofences`.
- **Attendance is read, never written.** Register, report and reprocess-preview checks use days that already exist (`knownDataRange`, `knownMonth`, `reprocessPreview` in `data/attendanceData.js`). If that data changes, update those values.
- **Only one run at a time per tenant.** Two *simultaneous* runs against the same tenant and employee would collide on the roster weeks. Running on CI is fine.
- **Timezone.** Dates are business-local ISO strings (`HRMS_BUSINESS_TZ`, default `Asia/Kolkata`). They are never parsed with the machine's timezone.

## Coverage matrix

| ID | Area | Scenario | Basis |
|---|---|---|---|
| REG-01 | Navigation & register | Page opens; filter controls and the 15 grid headers render | Observed |
| REG-03 | Register / empty state | A period without attendance gives 0 rows | Observed |
| REG-06 | Shift list | ZQA5 DAY is listed with timing 09:00 AM – 06:00 PM | Observed |
| RGL-01 | Edit / validation | Request grid headers; field-specific messages for Employee, In Time, Reason | Observed |
| RGL-02 | Edit | Type decides which time fields are shown and required | Observed |
| RPT-01 | Reports | Daily Register headers; "No records." empty state | Observed |
| RPT-03 | Clear filters | Clear Filter resets employee and sets From/To to today (business timezone) | Defaults observed |
| SHF-01 | Shift creation | Standard shift with rules on General, Late/Early, Overtime and Working Days; listed (Type, Timing, Night, Active, Assigned); every value read back after reopening | Observed |
| SHF-02 | Shift creation | Flexible (Windowed): mode, window and core hours persist | Observed fields |
| SHF-03 | Shift creation | Night shift 22:00–06:00 is listed with Night = Yes | Observed (NIGHT SHIFT row) |
| SHF-04 | Shift edit | Rename + Entry Grace change persist; edit page shows the versioning note | Observed |
| SHF-05 | Shift delete | Unassigned shift deleted after the "Delete shift" confirmation | Observed |
| SHF-06 | Shift delete | A shift on the roster has no Delete action ("Used on the roster — cannot be deleted") | Observed |
| SHF-V01–V11 | Shift validation | Empty name, start = end, end before start, standard > schedule, absent > standard, full-day > standard, max counted < full-day, max continuous > standard, duplicate name (case-insensitive), windowed without core, core outside window. Each one is refused with the exact text | Observed |
| SHF-07 | Shift rules | Late-arrival explanation updates with grace and tolerance | Observed |
| SHF-08 | Shift form | Unsaved-changes guard: Continue Editing keeps the form; Discard saves nothing | Observed |
| SHF-09 | Shift list | Filters: Type = Flexible; Night shifts only | Observed controls |
| ROS-01 | Roster | Employee-scope assignment listed as Upcoming with Edit and Delete | Observed |
| ROS-02 | Roster | Editing Effective To persists after a reload | Observed |
| ROS-03 | Roster | Delete upcoming assignment: confirmation text, success message, row gone | Observed |
| ROS-04 | Roster | Overlapping assignment refused ("…timings overlap on Wednesday, 27 Jan 2027…"); nothing saved | Observed |
| ROS-06 | Roster validation | Field-specific: Shift, Target (employee and branch wording), Effective From | Observed |
| ROS-07 | Roster validation | Effective To before Effective From is blocked by the form (`min`, `rangeUnderflow`) | Observed |
| ROS-08 | Roster form | Scope options are Branch, Department, Employee (no Company); target control changes with scope; Effective From defaults to tomorrow | Observed |
| GEO-01 | Geofences | Employee location saved (default scope Employee, radius 100, Active on); listed as Approved, Lat/Long to 6 decimals, radius "150 m" | Observed |
| GEO-02 | Geofences validation | Name, latitude, longitude required. "Select the employee" only appears once the other fields are valid (two-stage) | Observed |
| GEO-03 | Geofences validation | Latitude outside −90…90, longitude outside −180…180, radius outside 1…100000 m: each refused with its own message | Observed |
| GEO-04 | Geofences delete | "Delete this location?" → Yes → row gone | Observed |
| GEO-05 | Geofences list | Approval Status filter = Approved | Observed controls |
| RPK-01 | Report Pack | Late Login / Early Logout, Overtime Register, Regularization Log, Device Data: documented columns | Observed |
| RPK-02 | Report Pack | Monthly Summary and Absenteeism Trend columns, for a month that has data (Monthly Summary may add one column per leave type) | Observed |
| RPK-03 | Report Pack | Muster Roll: Employee + one column per day; the fixed legend codes (the month's leave codes are listed too) | Observed |
| RPK-04 | Report Pack | Device Data punch sources: Biometric Device, Mobile App, Screen Tracker | Observed |
| RPK-07 | Cross-report | Monthly Summary vs Muster Roll: Absent = "A" days, Half = "HD" days, Present = "P" days + ½ × "HD" days | Observed (Oct and Nov 2026) |
| RPK-08 | Cross-report | Absenteeism % = Absent ÷ (Present + Absent) × 100 | Observed on one row; how LOP is counted is **INFERRED** |
| TSH-01 | Timesheet | Columns; default period = first of the month → today (business timezone) | Observed |
| ESS-01 | My Workspace | Attendance tabs; "Today ·" and "This Month ·" cards; Present/Absent/Late labels | Observed |
| ESS-02 | My Workspace | History columns and the status filter options | Observed |
| ESS-03 | My Workspace | Device Data columns and the Source / Type / Status filters | Observed |
| ESS-04 | My Workspace | Calendar legend; Previous / Next month navigation | Observed |
| ESS-05 | My Workspace | My Shift shows a shift or "No shift is assigned to you"; My Locations shows a list or "No work locations yet" | Observed (no-shift state only) |
| SYN-01 | Leave ↔ Attendance | Columns, the note about how LOP flows to payroll, the Sync status filter. Recalculate is never clicked | Observed |
| CMP-01 | Comp-Off Approval | Tabs with counts, bulk Approve/Reject buttons, columns | Observed |
| LER-01 | Late/Early request | Grid headers; Type options; Date defaults to today; required messages | Observed |
| LER-03 | Late/Early request | Type Early Out relabels the time field "Expected Out *" | Observed |
| ROS-09 | Fill Roster Gap | All four required messages; From/To capped at yesterday. Never submitted | Observed |
| RPR-01 | Reprocess | Scope options; From/To default to and are capped at yesterday; reason, then employee validation; history columns | Observed |
| RPR-02 | Reprocess | One-employee preview: "1 employee(s)", "5 employee-day(s)"; Cancel. Run is never clicked | Observed |
| ROLE-01 | Permissions (gated) | A non-admin login is refused on the admin attendance pages | Needs `HRMS_ATT_LIMITED_*`; refusal text **INFERRED** |
| OTA-01 | Overtime claim | Add Overtime: Date defaults to today; one required message per field | Observed |
| FIN-01 | Finalization | Runs grid headers; Start / Refresh form fields (nothing is run) | Observed |

### Change pack 25 Sep – 10 Oct 2026 (`attendance_changes_2026_10.spec.js`)

Checks from *HRMS Attendance — What's New for Testing* that need no punches and no second login (observed 6–7 Nov 2026; re-checked against release 2026.11.1 on 14 Nov 2026). Each test quotes the pack's card ID.

| ID | Checks |
|---|---|
| CHG-SHF-01 | New day-length field names; old names gone |
| CHG-SHF-01b | Fully Flexible shows "Minimum Hours for Half Day" — **fails until BUG-01 is fixed** |
| CHG-SHF-02 | Fully Flexible: Maximum Counted below Standard Working Hours refused |
| CHG-SHF-03 | Break Deduction Actual/Fixed; Fixed shows "Deduct Break After" + hint |
| CHG-SHF-04 | "Work on weekly off" / "Work on holiday" selects (Allowed / with an approved request / Not allowed), default Allowed; worked off-day note |
| CHG-SHF-05 | New-shift defaults (tolerances 0, outcomes Warning, GPS off, Prevent duplicate off, limits 0) |
| CHG-SHF-06 | Duplicate-punch gap 1–60 refused at 0; gap disabled when unticked |
| CHG-SHF-07 | Roster Effective From min = today, default tomorrow |
| CHG-RPT-03 / 03b | Default dates per report; typed range kept; month title changes only on Apply |
| CHG-RPT-04 | Sort by Worked carries on to page 2 |
| CHG-RPT-05 | Device Data Rejected tooltip; no "Not Found" column |
| CHG-RPT-06 | Muster holiday cell names the holiday on hover |
| CHG-RPT-07 | Department filter is an indented tree |
| CHG-REQ-01 / 03 | Late/Early status filter (Reverted, no Sent Back); delete only on decided rows |
| CHG-REQ-06/07 | Correction hint per type |
| CHG-ESS-07 | Geofence "View on map" opens Google Maps at the row's coordinates |
| CHG-REQ-02 | ESS Late/Early reason dropdown and its two messages (nothing submitted) |
| CHG-ESS-02 | ESS Device Data defaults (1st → today) and To-before-From message |
| CHG-ESS-02b | ESS History defaults 1st → today — **fails until BUG-02 is fixed** |
| CHG-ESS-03 | Overtime request offered only when the dashboard shows an Overtime tile |
| CHG-ESS-01 / 05 | Team Calendar opens on All Members; Form 12B offers only current + previous FY |
| CHG-REQ-10 | Add Location button reads "Submit" |
| CHG-ESS-06 / OTH-01 | No "My Approvals" under Core HR › Approvals; no raw `&amp;` in the menu |
| CHG-NTF-03 | HR Reminders has no "Joiner not started" event |
| OFD-01 | New page **Off-Day Work Requests** (release 2026.11.1): grid, Status / Day filters, "Record a Request" form — reason then employee required; nothing is recorded |

Not automated from the pack (need punches or another login): ATT-01…10 results, REQ-05/08/09/11/12/13 approval flows, ESS-04, RPT-01/02/08 role and visibility rules, NTF-01/02/04, OTH-02. They were tested by hand — see the change-pack test report.

### Not automated, and why

| Requirement | Why |
|---|---|
| Marking attendance and its outcomes: check-in/out, late, early, overtime, missing punch-out, overnight, duplicates, rules engine (status, worked time, OT limit, OT approval), report rows for a new day, Excel export content, Timesheet ↔ Register | The web has no check-in button; punches come from devices and the mobile app. The only web way to create them is the Test Data Generator, which the suite no longer uses (it's a data-entry utility, not part of the module). |
| Regularization and Late/Early request lifecycles (raise → approve/reject → effect on the day) | They need an attendance day to correct. Only the forms and validation are automated. |
| Roster → attendance (which shift a day is judged against), employee-scope over department-scope | Checking it needs a generated day or a generator preview. Roster create/edit/delete/overlap are automated. |
| Mobile-app / biometric / selfie punches, geofence enforcement at punch time | These come from devices and the mobile app, not the web. |
| Finalization runs, Check & Update Absences, Leave ↔ Attendance "Recalculate period", Reprocess "Run Reprocess" | Each one locks or recomputes data for every employee in the scope. Only the forms, validation and the Reprocess *preview* are automated. |
| Fill Roster Gap submission | The app states a gap fill is permanent: it can't be edited or deleted afterwards. Validation is automated (ROS-09). |
| Creating holidays or applying leave for attendance checks | Holidays change company calendars, and leave records have no clean undo. The Leave ↔ Attendance and Comp-Off pages are covered as page contracts. |
| Shift Premium, Punch/Geo limits (duplicate gap, max punches), Regularization/Payroll limits, late *tiers* | The fields are known, but their effect needs payroll or device punches. |

### Needs clarification

| Topic | Observation |
|---|---|
| Two-stage validation | Late/Early, Geofence and Reprocess forms report the employee only after the other required fields are valid. Is that intended? |
| My Shift wording | My Shift says a shift can come from "the whole company", but Shift Roster offers no Company scope. |
| Session Details time zone | The dialog showed 3:30 AM for a 09:00 punch on 22 Oct 2026 (found manually; not automated any more). |

## Setup

1. `npm ci`.
2. `npx playwright install chromium` (skip this if Chromium is already installed).
3. Create `.env` in the repo root. It is gitignored.

   ```
   HRMS_BASE_URL=https://hrms-test.progbiz.in
   HRMS_COMPANY_CODE=pbhrms
   HRMS_USERNAME=amit
   HRMS_PASSWORD=********
   ```

   Optional overrides are listed in `.env.example` and `hrms/data/attendanceData.js`:
   - the dedicated employee (`HRMS_ATT_EMPLOYEE_*`)
   - the shifts
   - the known data ranges (`HRMS_ATT_KNOWN_*`, `HRMS_ATT_REPROCESS_*`)

### Optional account (enables the gated test)

```
HRMS_ATT_LIMITED_USERNAME=...      # a login WITHOUT attendance-admin rights        → ROLE-01
HRMS_ATT_LIMITED_PASSWORD=...
```
Without it ROLE-01 is reported as **skipped**, with the reason shown.

## Run

```bash
npm run test:hrms:attendance                    # whole Attendance suite (HRMS_WORKERS=2 by default)
npx playwright test -c hrms/playwright.config.js hrms/tests/14_attendance -g "SHF-01"   # one scenario
HEADED=1 npm run test:hrms:attendance           # watch it
npm run report:hrms                             # open the HTML report (reports/hrms-html)
```

On failure, the run keeps a screenshot, a trace and a video (`retain-on-failure`, from the HRMS config). The evidence reporter also copies them to `reports/hrms-evidence/<run time>/index.html`. Set `HRMS_EVIDENCE=all` to keep them for every test.

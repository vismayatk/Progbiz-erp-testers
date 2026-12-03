'use strict';

/**
 * Attendance automation — test data.
 *
 * Every value below was OBSERVED on hrms-test.progbiz.in (company pbhrms) on 22 Oct 2026,
 * unless it is marked "PLACEHOLDER". Change values here, not in the specs.
 *
 * Data model
 * ──────────
 * • The suite never creates attendance rows (the Test Data Generator is not used). Attendance
 *   checks are read-only against days that already exist for the dedicated employee.
 * • Records the suite DOES create (shifts, roster rows, geofences) carry a run-unique name or a
 *   test-owned future week, and are deleted in teardown (see fixtures/attendanceFixtures.js).
 */

const env = process.env;

/** Business timezone of the tenant (branch-local times; "Manual times (branch-local …)"). */
const BUSINESS_TZ = env.HRMS_BUSINESS_TZ || 'Asia/Kolkata';

/**
 * Dedicated attendance test employee, shown everywhere as "<Name> [<CODE>]".
 * PLACEHOLDER default: "Test [PB0006]" is a QA-only employee on hrms-test (joined 08 Sep 2026).
 * Set HRMS_ATT_EMPLOYEE_NAME / HRMS_ATT_EMPLOYEE_CODE / HRMS_ATT_EMPLOYEE_JOINED for your own.
 */
const employee = {
  name:   env.HRMS_ATT_EMPLOYEE_NAME   || 'Test',
  code:   env.HRMS_ATT_EMPLOYEE_CODE   || 'PB0006',
  joined: env.HRMS_ATT_EMPLOYEE_JOINED || '2026-09-08',
  get label() { return `${this.name} [${this.code}]`; },
};

/**
 * Existing shifts the suite reads (rules read from the shift form on 22 Oct 2026).
 * REG-06 re-checks the timing shown on /shifts so stale expectations fail loudly.
 */
const shifts = {
  day: {
    name: env.HRMS_ATT_DAY_SHIFT || 'ZQA5 DAY',
    timing: '09:00 AM - 06:00 PM',
    start: '09:00', end: '18:00',
    breakDeduction: 'Actual',      // no break punches → nothing deducted
    entryGraceMin: 10, lateToleranceMin: 5,
    exitGraceMin: 10, earlyToleranceMin: 5,
    otAfterMin: 30, otMinBlockMin: 15, otRounding: '15 min, round down',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  },
  night: {
    name: env.HRMS_ATT_NIGHT_SHIFT || 'NIGHT SHIFT',
    timing: '10:00 PM - 06:00 AM',
  },
};

/**
 * A past range that already HAS rows for the default employee (17 Daily Register rows on 22 Oct
 * 2026). Empty-state tests first load this range so that "no rows" afterwards provably comes from
 * the new query and not from a grid that never loaded.
 */
const knownDataRange = {
  from: env.HRMS_ATT_KNOWN_FROM || '2026-09-08',
  to:   env.HRMS_ATT_KNOWN_TO   || '2026-10-17',
};

/** A month that already has Daily rows for the default employee (read-only report checks). */
const knownMonth = {
  month: env.HRMS_ATT_KNOWN_MONTH || 'October',
  year:  Number(env.HRMS_ATT_KNOWN_YEAR || 2026),
  days:  Number(env.HRMS_ATT_KNOWN_MONTH_DAYS || 31),
};

/** A day before the employee joined — always empty (empty-state checks). */
const dates = {
  beforeJoining: env.HRMS_ATT_DATE_BEFORE_JOINING || '2026-09-01',
};

/** Reprocess preview range (past days of the default employee) and the counts it shows. */
const reprocessPreview = {
  from: env.HRMS_ATT_REPROCESS_FROM || '2026-10-13',
  to:   env.HRMS_ATT_REPROCESS_TO   || '2026-10-17',
  employees: 1,
  employeeDays: 5,
};

/** Optional account for the gated test (skipped with a reason when unset). */
const gated = {
  limitedUser: env.HRMS_ATT_LIMITED_USERNAME ? { username: env.HRMS_ATT_LIMITED_USERNAME, password: env.HRMS_ATT_LIMITED_PASSWORD } : null,
};

/** Exact UI texts observed on 22 Oct 2026. */
const messages = {
  regularization: {
    employeeRequired: 'Select the employee',
    inTimeRequired:   'Enter the in time',
    reasonRequired:   'Enter a reason',
  },
  reports: { empty: 'No records.' },
};

/** Column headers observed on each grid. */
const headers = {
  register: ['SL.No', 'Employee Code', 'Employee Name', 'Date', 'Period', 'Employee Status', 'Entry Time',
    'Exit Time', 'Worked Hours', 'Over Time Hours', 'Balance Working Hours', 'Must Work Hour', 'Fixed Hours',
    'Total Hours', 'Session Details'],
  dailyRegister: ['Date', 'Employee', 'Shift', 'Checked In', 'Checked Out', 'Status', 'Late Login',
    'Early Logout', 'Worked', 'Break Time', 'OT (measured)', 'Approved OT'],
  regularization: ['Sl.No', 'Employee', 'Date', 'Raised On', 'Type', 'In', 'Out', 'Reason', 'Remark',
    'Raised By', 'Status', 'Action'],
};

module.exports = { BUSINESS_TZ, employee, shifts, dates, knownDataRange, knownMonth, reprocessPreview, gated, messages, headers };

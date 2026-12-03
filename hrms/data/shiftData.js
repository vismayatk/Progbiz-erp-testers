'use strict';

/**
 * Shifts & Rules / Shift Roster — test data. Observed on hrms-test (pbhrms), 22 Oct 2026.
 *
 * Shift names are unique per test and per worker process: "PWATT <KEY> <RUN_ID>". Every shift a
 * test creates is deleted in that test's teardown (the shift is never put on the roster, so the
 * app allows deletion). Roster rows are created only at EMPLOYEE scope for the dedicated
 * attendance employee, only in the future (Upcoming), and deleted in teardown — branch and
 * department scopes are exercised for validation only, because they would change the roster of
 * real employees.
 */
const { RUN_ID } = require('./naming');
const { employee } = require('./attendanceData');

const shiftName = key => `PWATT ${key} ${RUN_ID}`;

/**
 * @typedef {object} ShiftSpec
 * @property {string} [name]
 * @property {'Standard'|'Flexible'} [type]
 * @property {'Windowed'|'Fully Flexible'} [flexibleMode]
 * @property {boolean} [active]
 * @property {boolean} [night]
 * @property {Object<string,string>} [times]        label → "HH:MM"
 * @property {Object<string,[number,number]>} [durations] label → [hours, minutes]
 * @property {'Actual'|'Fixed'} [breakDeduction]
 * @property {Object<string,string|number>} [lateEarly] label → value (Late/Early tab)
 * @property {{eligible:boolean, numbers?:object, durations?:object, selects?:object}} [overtime]
 * @property {string[]} [workingDays]
 */

/** A Standard day shift with rules on several tabs (every value is read back after saving). */
const standardFull = key => ({
  name: shiftName(key),
  type: 'Standard',
  night: false,
  times: { 'Start Time': '08:30', 'End Time': '17:30' },
  durations: {
    'Break Duration': [1, 0],
    'Standard Working Hours': [8, 0],
    'Absent Threshold': [2, 0],
    'Minimum Hours for Full Day': [6, 0],
    'Maximum Counted Hours': [12, 0],
  },
  breakDeduction: 'Fixed',
  lateEarly: { 'Entry Grace Time': 10, 'Late Tolerance': 5, 'Exit Grace Time': 10, 'Early Leave Tolerance': 5 },
  overtime: {
    eligible: true,
    numbers: { 'Overtime After': 30, 'Minimum OT Block': 15 },
    durations: { 'Daily OT Limit': [4, 0] },
    selects: { 'Rounding interval': '15 Minutes', 'Rounding method': 'Round Down' },
  },
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  list: { Type: 'Standard', Timing: '08:30 AM - 05:30 PM', Night: '-', Active: 'Yes', Assigned: '—' },
});

const flexibleWindowed = key => ({
  name: shiftName(key),
  type: 'Flexible',
  flexibleMode: 'Windowed',
  times: { 'Window Open': '08:00', 'Window Close': '20:00', 'Core Start': '10:00', 'Core End': '16:00' },
  durations: { 'Standard Working Hours': [8, 0] },
  list: { Type: 'Flexible', Active: 'Yes' },
});

const nightShift = key => ({
  name: shiftName(key),
  type: 'Standard',
  night: true,
  times: { 'Start Time': '22:00', 'End Time': '06:00' },
  list: { Type: 'Standard', Timing: '10:00 PM - 06:00 AM', Night: 'Yes', Active: 'Yes' },
});

/**
 * Invalid General-tab settings and the exact refusal text (popup) observed. Each case starts from
 * a fresh New Shift form (defaults 09:00–18:00, no break, Standard/Absent/Full-day/Max empty or 0).
 */
const invalidCases = [
  { id: 'SHF-V01', title: 'empty name', spec: { name: '' }, field: 'Shift Name', fieldText: 'Enter the shift name' },
  { id: 'SHF-V02', title: 'start equals end', spec: { name: 'x', times: { 'Start Time': '09:00', 'End Time': '09:00' } },
    popup: 'Start Time and End Time cannot be the same. Set an end time, and tick Night for a shift that runs past midnight.' },
  { id: 'SHF-V03', title: 'end before start without Night', spec: { name: 'x', times: { 'Start Time': '18:00', 'End Time': '09:00' } },
    popup: 'End Time is before Start Time. Tick Night (cross-midnight) for a shift that runs past midnight.' },
  { id: 'SHF-V04', title: 'standard hours longer than schedule less break', spec: { name: 'x', durations: { 'Standard Working Hours': [10, 0] } },
    popup: 'Standard Working Hours (10h) are longer than the schedule less the break provides (9h)' },
  { id: 'SHF-V05', title: 'absent threshold above standard', spec: { name: 'x', durations: { 'Standard Working Hours': [8, 0], 'Absent Threshold': [9, 0] } },
    popup: 'Absent Threshold (9h) cannot be longer than the Standard Working Hours (8h)' },
  { id: 'SHF-V06', title: 'full-day minimum above standard', spec: { name: 'x', durations: { 'Standard Working Hours': [8, 0], 'Minimum Hours for Full Day': [9, 0] } },
    popup: 'Minimum Hours for Full Day (9h) cannot be longer than the Standard Working Hours (8h).' },
  { id: 'SHF-V07', title: 'maximum counted below full-day minimum', spec: { name: 'x', durations: { 'Standard Working Hours': [8, 0], 'Minimum Hours for Full Day': [6, 0], 'Maximum Counted Hours': [5, 0] } },
    popup: 'Maximum Counted Hours (5h) cannot be less than the Minimum Hours for Full Day (6h)' },
  { id: 'SHF-V08', title: 'maximum continuous work above standard', spec: { name: 'x', durations: { 'Standard Working Hours': [8, 0], 'Maximum Continuous Work Duration': [9, 0] } },
    popup: 'Maximum Continuous Work Duration (9h) cannot be longer than the Standard Working Hours (8h)' },
  { id: 'SHF-V09', title: 'duplicate name in another letter case', spec: { name: 'zqa5 day' },
    popup: "A shift named 'zqa5 day' already exists. Give this shift a different name." },
  { id: 'SHF-V10', title: 'windowed flexible without core hours', spec: { name: 'x', type: 'Flexible', flexibleMode: 'Windowed' },
    popup: 'A windowed flexible shift needs Core Start and Core End.' },
  { id: 'SHF-V11', title: 'core hours outside the window', spec: { name: 'x', type: 'Flexible', flexibleMode: 'Windowed', times: { 'Core Start': '08:00', 'Core End': '12:00' } },
    popup: 'Core hours (08:00 AM - 12:00 PM) must fall inside the flexible window (09:00 AM - 06:00 PM).' },
];

const lateExplainer = {
  zero: 'A late mark is raised once an arrival is 1 minute or more after the shift start.',
  grace10tol5: 'A late mark is raised once an arrival is 15 minutes or more after the shift start. Arrivals within the first 10 minutes after the start are not recorded at all. Between 11 and 14 minutes after the start, the late minutes are recorded but no mark is raised.',
};

/** Roster scenarios: each test owns a future week (Mon–Fri) so parallel tests never overlap. */
const roster = {
  employee: employee.label,
  shift: process.env.HRMS_ATT_DAY_SHIFT || 'ZQA5 DAY',
  protectedShift: 'NIGHT SHIFT',          // on the roster → "Used on the roster — cannot be deleted"
  branches: ['Main Branch', 'Kannur'],
  weeks: {
    create:  { from: '2027-01-04', to: '2027-01-08' },
    edit:    { from: '2027-01-11', to: '2027-01-15', newTo: '2027-01-13' },
    remove:  { from: '2027-01-18', to: '2027-01-22' },
    overlap: { from: '2027-01-25', to: '2027-01-29', clashFrom: '2027-01-27', clashTo: '2027-01-28', clashDay: 'Wednesday, 27 Jan 2027' },
  },
  messages: {
    shift: 'Select a shift',
    employee: 'Select the employee for this assignment',
    branch: 'Select the branch for this assignment',
    from: 'Select the effective from date',
    overlap: /is already assigned here and its timings overlap on/,
  },
};

module.exports = { shiftName, standardFull, flexibleWindowed, nightShift, invalidCases, lateExplainer, roster };

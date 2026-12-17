'use strict';

/**
 * Module presets — map a short module name to how it runs, so each module can be run on its own
 * (`npm run hrms:leave`) and all together (`npm run hrms:all`). Used by hrms/scripts/run-module.js.
 *
 * Most modules are a SECTION of the one linear run (tests/00_linear) — the runner sets HRMS_SECTION
 * and the linear spec walks just that sidebar section (the run employee is created/bootstrapped as
 * needed). A few modules are their OWN spec file (e.g. WFH) and run by path instead.
 *
 * Sections come from data/hrmsPages.js: Core HR, Recruitment, Onboarding, Attendance, Leave,
 * Payroll, My Workspace (ESS), Helpdesk, Referral, Resignation & Exit.
 */
module.exports = {
  // section slices of the linear run
  'core-hr':     { section: 'Core HR' },
  recruitment:   { section: 'Recruitment' },
  onboarding:    { section: 'Onboarding' },
  attendance:    { section: 'Attendance' },
  leave:         { section: 'Leave' },
  payroll:       { section: 'Payroll' },
  ess:           { section: 'My Workspace' },      // Employee Self Service
  helpdesk:      { section: 'Helpdesk' },
  referral:      { section: 'Referral' },

  // standalone / dedicated module spec suites (deep, assertion-backed coverage per module)
  'core-hr-spec': { spec: ['hrms/tests/01_core_hr'] },
  'recruitment-spec': { spec: ['hrms/tests/02_recruitment'] },
  'onboarding-spec': { spec: ['hrms/tests/15_onboarding'] },
  'attendance-spec': { spec: ['hrms/tests/14_attendance'] },   // 12 specs — register, regularization, reports, shift roster/rules, geofences, timesheet sync…
  'leave-spec':    { spec: ['hrms/tests/05_leave'] },
  'ess-spec':      { spec: ['hrms/tests/05_ess'] },
  'my-workspace':  { spec: ['hrms/tests/09_my_workspace'] },
  'helpdesk-spec': { spec: ['hrms/tests/08_helpdesk'] },
  'referral-spec': { spec: ['hrms/tests/07_referral'] },
  'payroll-spec':  { spec: ['hrms/tests/10_payroll'] },
  resignation:   { spec: ['hrms/tests/11_resignation'] }, // Resignation & Exit — full lifecycle (incl. F&F)
  wfh:           { spec: ['hrms/tests/13_wfh'] },     // Work From Home — self-contained
  meeting:       { spec: ['hrms/tests/14_meeting'] }, // Meeting Management — self-contained
  e2e:           { spec: ['hrms/tests/12_e2e'] },     // end-to-end employee lifecycle

  // blocker sweep — breadth, report-only: visit every page (page-health) and open every page's
  // primary action/button (action-reachability). Finds server errors / dead pages / broken
  // launchers across the whole app; does NOT submit anything. Reports → reports/{page,action}-sweep/.
  sweep:         { spec: ['hrms/tests/00_sweep'] },

  // the whole suite
  linear:        { spec: ['hrms/tests/00_linear'] },               // every page, one tab
  // `all` = COMPLETE HRMS in one run: the linear walk of every sidebar page + every dedicated,
  // deep module suite (core-hr, recruitment, onboarding, attendance, leave, ess, my-workspace,
  // helpdesk, referral, payroll, resignation, wfh, meeting) + the end-to-end lifecycle + the blocker
  // sweep (page-health + action/button reachability). (Legacy generic specs — 00_smoke/all_pages,
  // 03_attendance, 06_attendance, 04_leave, 03_onboarding — are intentionally excluded: superseded
  // by the sweep and the newer per-module suites above.)
  // isolate: true → the runner executes each spec path as its OWN Playwright invocation, so
  // global-setup re-authenticates (fresh admin token) at the start of every module. Without this
  // the whole 5+ hour aggregate shares ONE login saved at t=0; it expires after ~2 h and every
  // later module bounces to /login (mass false failures). Per-module invocation bounds session age
  // to a single module (none exceeds the token lifetime) and isolates a crashing module.
  all:           { isolate: true, spec: [
    'hrms/tests/00_linear',
    'hrms/tests/01_core_hr',
    'hrms/tests/02_recruitment',
    'hrms/tests/15_onboarding',
    'hrms/tests/14_attendance',
    'hrms/tests/05_leave',
    'hrms/tests/05_ess',
    'hrms/tests/09_my_workspace',
    'hrms/tests/08_helpdesk',
    'hrms/tests/07_referral',
    'hrms/tests/10_payroll',
    'hrms/tests/11_resignation',
    'hrms/tests/13_wfh',
    'hrms/tests/14_meeting',
    'hrms/tests/12_e2e',
    'hrms/tests/00_sweep',
  ] },
};

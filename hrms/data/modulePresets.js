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

  // standalone module spec files
  resignation:   { spec: ['hrms/tests/11_resignation'] }, // Resignation & Exit — full lifecycle (incl. F&F)
  wfh:           { spec: ['hrms/tests/13_wfh'] },     // Work From Home — self-contained
  meeting:       { spec: ['hrms/tests/14_meeting'] }, // Meeting Management — self-contained

  // blocker sweep — breadth, report-only: visit every page (page-health) and open every page's
  // primary action/button (action-reachability). Finds server errors / dead pages / broken
  // launchers across the whole app; does NOT submit anything. Reports → reports/{page,action}-sweep/.
  sweep:         { spec: ['hrms/tests/00_sweep'] },

  // the whole suite
  linear:        { spec: ['hrms/tests/00_linear'] },               // every page, one tab
  // `all` = full functional coverage (linear walk + standalone module specs) PLUS the blocker sweep
  // (page-health + action/button reachability), so one run exercises every module AND flags any page
  // or button that fails to load/open across the whole app.
  all:           { spec: ['hrms/tests/00_linear', 'hrms/tests/11_resignation', 'hrms/tests/13_wfh', 'hrms/tests/14_meeting', 'hrms/tests/00_sweep'] },
};

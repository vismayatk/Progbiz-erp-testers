'use strict';

/**
 * Attendance fixtures.
 *
 *   const { test, expect } = require('../../fixtures/attendanceFixtures');
 *   test('…', async ({ page, ownedShifts }) => { … });
 *
 * Every fixture registers records a test CREATES (shifts, roster rows, geofences) and deletes
 * them in teardown — pass or fail — so reruns, retries and parallel workers start clean.
 * The suite never creates attendance: the Test Data Generator is not used.
 */
const base = require('@playwright/test');
const { ShiftRulesPage } = require('../pages/attendance/ShiftRulesPage');
const { RosterPage } = require('../pages/attendance/RosterPage');
const { GeofencePage } = require('../pages/attendance/GeofencePage');
const data = require('../data/attendanceData');

const test = base.test.extend({

  /**
   * Register shift names a test creates; teardown deletes them (in a separate tab), pass or fail.
   * Usage: `ownedShifts.add(name)` right before saving.
   */
  ownedShifts: async ({ context }, use) => {
    const names = new Set();
    await use(names);
    if (!names.size) return;
    const p = await context.newPage();
    const shifts = new ShiftRulesPage(p);
    await base.test.step('Cleanup: delete shifts created by this test', async () => {
      for (const n of names) await shifts.deleteShift(n);
    });
    await p.close();
  },

  /**
   * Register roster assignments ({target, shift, from, to}) a test creates; teardown deletes
   * them while they are still Upcoming. Before use, the same rows left by an interrupted run are
   * removed too (rerun/retry recovery) — only this suite's own employee + date ranges.
   */
  ownedAssignments: async ({ context }, use) => {
    const rows = [];
    const p = await context.newPage();
    const roster = new RosterPage(p);
    const api = {
      async claim(a) {
        rows.push(a);
        // Leftover from an interrupted earlier run (matched by target + shift + From, any To).
        await roster.deleteUpcoming({ ...a, to: undefined });
      },
      rows,
    };
    await use(api);
    await base.test.step('Cleanup: delete roster rows created by this test', async () => {
      for (const a of rows) await roster.deleteUpcoming({ ...a, to: undefined });
    });
    await p.close();
  },

  /** Register geofence names a test creates; teardown deletes them (separate tab), pass or fail. */
  ownedGeofences: async ({ context }, use) => {
    const names = new Set();
    await use(names);
    if (!names.size) return;
    const p = await context.newPage();
    const geo = new GeofencePage(p);
    await base.test.step('Cleanup: delete geofences created by this test', async () => {
      for (const n of names) await geo.deleteLocation(n);
    });
    await p.close();
  },
});

module.exports = { test, expect: base.expect, data };

'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace/attendance — "My Attendance": the employee's own attendance.
 *
 * Redesigned build (re-synced 2026-12): a tabbed page — "Dashboard", "Requests",
 * "Calendar", "History", "Punch Activities" — plus "My Locations" and a single
 * unified "Add Request" launcher (the old separate "Regularize" / "Raise OT"
 * buttons are gone; those are now request types raised from "Add Request").
 * The "History" tab holds the daily grid: Date | Shift | In | Out | Worked | OT |
 * Late | Early | Status | Regularized. Nothing is ever submitted by tests.
 */
class MyAttendancePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/attendance');

    this.historyTab   = this.button('History');
    this.addRequestBtn = this.button('Add Request');   // unified request launcher — never clicked
  }

  /** Switch to the "History" tab and wait for the attendance grid to render (read-only). */
  async openHistory() {
    if (await this.historyTab.count()) await this.historyTab.click().catch(() => {});
    await this.grid.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
    await this.waitReady();
  }

  /** True when the unified "Add Request" launcher is present. */
  async hasAddRequest() { return (await this.addRequestBtn.count()) > 0; }

  /** History row count (the empty state renders as a single message row). */
  rowCount() { return this.gridRows.count(); }
}

module.exports = { MyAttendancePage };

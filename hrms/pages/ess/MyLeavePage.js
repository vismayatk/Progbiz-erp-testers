'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace/leave — "My Leave": the employee's leave hub.
 *
 * Redesigned build (re-synced 2026-12): a tabbed hub — "Apply for Leave",
 * "Overview", "Holidays", "Comp-Off", "Balance List", "Policy", "Policy History",
 * "Request Revert". "Apply for Leave" opens the application form (Leave Type*
 * select + a Description* textarea #remarks; the date/half-day fields reveal
 * after a leave type is chosen). The "Overview" tab lists leave requests
 * (Sl.No | Applied On | Leave Type | Start Date | End Date | Approval Status |
 * Remarks | Action); "Balance List" holds the balances grid. "Submit Request"
 * creates a real leave request — exposed but NEVER clicked by tests.
 */
class MyLeavePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/leave');

    // ── tabs / launchers ───────────────────────────────────────────────────
    this.applyTab      = this.button('Apply for Leave');
    this.overviewTab   = this.button('Overview');
    this.balanceTab    = this.button('Balance List');

    // ── "Apply for Leave" form ─────────────────────────────────────────────
    this.leaveTypeSelect  = this.main.locator('select').first();           // "Choose" placeholder
    this.reasonTextarea   = this.main.locator('#remarks, textarea').first();
    this.submitRequestBtn = this.buttonContaining('Submit');               // final submit — never clicked

    // the two grids (first table on the active tab)
    this.requestsGrid     = this.main.locator('table').first();
    this.balancesGrid     = this.main.locator('table').first();
  }

  /** Open the "Apply for Leave" form and wait for its Leave Type select. */
  async openApplyForm() {
    if (await this.applyTab.count()) await this.applyTab.click().catch(() => {});
    await this.leaveTypeSelect.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await this.page.waitForTimeout(400);
  }

  /** Switch to the "Overview" tab (leave-requests grid) — read-only. */
  async openOverview() {
    if (await this.overviewTab.count()) { await this.overviewTab.click().catch(() => {}); await this.waitReady(); }
  }

  /** Switch to the "Balance List" tab (balances grid) — read-only. */
  async openBalances() {
    if (await this.balanceTab.count()) { await this.balanceTab.click().catch(() => {}); await this.waitReady(); }
  }

  /** Option labels of the Leave Type select. */
  leaveTypeOptions() { return this.leaveTypeSelect.locator('option').allTextContents(); }

  /** Header texts of the currently-shown grid. */
  async requestsHeaderTexts() {
    const cells = this.requestsGrid.locator('thead th, thead td');
    const n = await cells.count();
    const out = [];
    for (let i = 0; i < n; i++) out.push((await cells.nth(i).innerText()).trim());
    return out.filter(Boolean);
  }

  requestsRowCount() { return this.requestsGrid.locator('tbody tr').count(); }
  balancesRowCount() { return this.balancesGrid.locator('tbody tr').count(); }
}

module.exports = { MyLeavePage };

'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { escapeRe, rowToObject } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * Attendance › Overtime Approval (/overtime-approval).
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  - Card "Overtime Queue" with "Add Overtime"; grid Sl.No | Employee | Date | Shift |
 *    Claimed Window | Overtime | Eligible | Payout | Status | Remark | Exported | Action.
 *  - "Add Overtime" opens a modal: Employee * (type-ahead), Date * (defaults to today),
 *    Start Time *, End Time *, "Overtime that counts" (computed); Cancel / Save.
 *  - Empty Save: "Choose the employee who worked the overtime", "Enter the time the overtime
 *    started", "Enter the time the overtime ended".
 *  - Overtime measured by the engine on a shift with "Approval mandatory" is queued here as Pending
 *    (observed 2 Nov 2026: 4h 30m worked, Eligible 2h under a 2h daily limit), with a Payout choice
 *    (Pay / Comp Off) and row actions Track approval / Approve / Reject.
 *  - Approve opens "Approve Overtime — <employee> · <date>" (Remark textarea, Cancel / Approve). Over
 *    the daily limit a second popup "Overtime over policy" offers "Pay full (…)" / "Only <eligible>".
 *    Result popup: "Decision saved". The default list filter is Pending; Status filter lives in
 *    #filterOffcanvas (Status, Employee, From Date, To Date → Apply Filter).
 */
class OvertimeQueuePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'overtime-approval');
    this.addBtn  = page.getByRole('button', { name: 'Add Overtime' });
    this.dialog  = page.locator('.modal.show').filter({ has: page.locator('.modal-title', { hasText: 'Add Overtime' }) });
    this.saveBtn = this.dialog.getByRole('button', { name: 'Save' });
    this.grid    = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Claimed Window' }) });
  }

  async open() { await this.openAndWaitFor(this.grid); }

  async openAdd() {
    await expect(async () => {
      await this.addBtn.click();
      await expect(this.dialog).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }

  /** Field group: `div.col-12` / `div.col-6` holding the label, control and validation message. */
  group(label) {
    return this.dialog.locator('div.col-12, div.col-6').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  fieldError(label) { return this.group(label).locator('.validation-message'); }

  row(employee, iso) {
    const cell = t => this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(t)}\\s*$`) });
    return this.grid.locator('tbody tr').filter({ has: cell(employee) }).filter({ has: cell(slashDate(iso)) });
  }

  async rowData(employee, iso) {
    await expect(this.row(employee, iso)).toHaveCount(1);
    return rowToObject(this.grid, this.row(employee, iso));
  }

  /** Show rows of one status ("Pending" | "Approved" | "Rejected" | "-- All --"). */
  async showStatus(status) {
    const panel = this.page.locator('#filterOffcanvas');
    await expect(async () => {
      await this.page.locator('[data-bs-target="#filterOffcanvas"]').click();
      await expect(panel.getByRole('button', { name: 'Apply Filter' })).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await panel.locator('.mb-3').filter({ has: this.page.locator('label', { hasText: /^\s*Status\s*$/ }) })
      .locator('select').selectOption({ label: status });
    await panel.getByRole('button', { name: 'Apply Filter' }).click();
    await expect(panel).not.toHaveClass(/\bshow\b/);
  }

  /**
   * Approve one queued overtime row. `overLimit` answers the "Overtime over policy" popup:
   * 'eligible' → "Only <eligible>", 'full' → "Pay full (…)".
   */
  async approve(employee, iso, { remark = 'Approved by automation', overLimit = 'eligible' } = {}) {
    await this.row(employee, iso).locator('[data-bs-title="Approve"]').click();
    const modal = this.page.locator('.modal.show').filter({ hasText: 'Approve Overtime' });
    await expect(modal).toBeVisible();
    await modal.locator('textarea').fill(remark);
    await modal.getByRole('button', { name: 'Approve', exact: true }).click();
    const popup = this.page.locator('.swal2-popup');
    const policy = popup.filter({ hasText: 'Overtime over policy' });
    const saved = popup.filter({ hasText: 'Decision saved' });
    await expect(policy.or(saved).first()).toBeVisible();
    if (await policy.isVisible()) {
      await policy.getByRole('button', { name: overLimit === 'full' ? /^Pay full/ : /^Only / }).click();
      await expect(saved).toBeVisible();
    }
  }

  async close() {
    await this.dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(this.dialog).toBeHidden();
  }
}

module.exports = { OvertimeQueuePage };

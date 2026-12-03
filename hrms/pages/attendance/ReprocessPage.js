'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { escapeRe } = require('./gridHelpers');

/**
 * Attendance › Reprocess Attendance (/attendance-reprocess).
 *
 * Verified on hrms-test, 2 Nov 2026:
 *  - Card "Reprocess": Reprocess For * (One employee | A branch | A department | All employees;
 *    default One employee), Employee * (type-ahead), From Date *, To Date * (both default to and
 *    are capped at yesterday), Reason *; button "Preview".
 *  - Validation is two-stage: first "Enter why the attendance is being reprocessed.", then
 *    "Select the employee." once a reason is given.
 *  - Preview shows a summary box: "This run will judge again <N> employee(s) <M> employee-day(s)
 *    <from> – <to>", locked / unlocked finalizations, and buttons "Cancel" / "Run Reprocess".
 *    The suite never clicks "Run Reprocess".
 *  - History grid: Sl.No | Queued On | Reprocessed For | Dates | Reason | Status | Employees |
 *    Days Judged | Days Changed | Locked | Now Need Review | Overtime To Approve | Run By.
 */
class ReprocessPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'attendance-reprocess');
    this.card       = page.locator('.main-content .card').filter({ has: page.getByRole('button', { name: 'Preview' }) });
    this.previewBtn = this.card.getByRole('button', { name: 'Preview' });
    this.summary    = page.locator('.main-content div.border').filter({ hasText: /^\s*This run will judge again/ });
    this.cancelBtn  = page.locator('.main-content').getByRole('button', { name: 'Cancel', exact: true });
    this.runBtn     = page.locator('.main-content').getByRole('button', { name: 'Run Reprocess' });
    this.history    = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Days Judged' }) });
  }

  async open() { await this.openAndWaitFor(this.previewBtn); }

  group(label) {
    return this.card.locator('div[class*="col-md"]').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  field(label) { return this.group(label).locator('input, select, textarea').first(); }
  fieldError(label) { return this.group(label).locator('.validation-message'); }

  async pickEmployee(label) {
    const input = this.group('Employee').getByPlaceholder('Search employee…');
    const code = label.match(/\[(.+)\]/)?.[1] || label;
    const option = this.group('Employee').locator('ul.dropdown-menu.show').getByRole('button', { name: label, exact: true });
    await expect(async () => {
      await input.clear();
      await input.pressSequentially(code, { delay: 50 });
      await expect(option).toBeVisible({ timeout: 3_000 });
    }).toPass();
    await option.click();
    await expect(input).toHaveValue(label);
  }

  async setDate(label, iso) {
    const f = this.field(label);
    await f.fill(iso);
    await f.blur();
    await expect(f).toHaveValue(iso);
  }

  async setReason(text) {
    await this.field('Reason').fill(text);
    await this.field('Reason').blur();
  }

  /** Preview a one-employee run (never runs it). */
  async previewFor({ employee, from, to, reason }) {
    await this.setReason(reason);
    await this.pickEmployee(employee);
    await this.setDate('From Date', from);
    await this.setDate('To Date', to);
    await expect(async () => {
      await this.previewBtn.click();
      await expect(this.summary).toBeVisible({ timeout: 3_000 });
    }).toPass();
  }
}

module.exports = { ReprocessPage };

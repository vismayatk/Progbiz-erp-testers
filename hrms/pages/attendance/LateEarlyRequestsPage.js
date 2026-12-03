'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { escapeRe, rowToObject } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * Attendance › Late In / Early Out Requests (/late-early-requests).
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  - Page note: "Approval records the permission only. The day is still judged as punched, so a
 *    late mark or penalty applies exactly as it would without the request."
 *  - "Add New" → "Raise a Request" card: Employee * (type-ahead), Type * (Late In | Early Out),
 *    Date * (defaults to today), Expected In * (time), Attachment, Reason *; Cancel / Submit.
 *  - Empty submit shows "Enter the expected time" and "Enter the reason for the request";
 *    NO message is shown for the empty Employee field (see README — needs clarification).
 *  - Grid: Sl.No | Employee | Date | Raised On | Type | Expected | Reason | Remark | Raised By |
 *    Status | Approval | Action. Row actions include Cancel request, Delete request, Track
 *    approval, Approve, Reject, Revert approval. Status filter: Pending | Approved | Rejected |
 *    Cancelled | Reverted.
 *  - Type "Early Out" relabels the time field "Expected Out *".
 *  - A request raised here by HR is approved at once: popup "Request recorded as approved", Raised By
 *    "HR", Status "Approved", actions Cancel request / Delete request (observed 2 Nov 2026).
 *  - Delete request → modal "Delete Request — Delete the late in request of <employee> for <d Mon
 *    yyyy>? It is removed from the lists." (optional Reason) → Delete → popup "Request deleted".
 */
class LateEarlyRequestsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'late-early-requests');
    this.addNewBtn = page.getByRole('button', { name: 'Add New' });
    this.card      = page.locator('.main-content .card').filter({ has: page.getByRole('button', { name: 'Submit' }) });
    this.submitBtn = this.card.getByRole('button', { name: 'Submit' });
    this.note      = page.getByText(/^Approval records the permission only\./);
    this.grid      = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Expected' }) });
  }

  async open() { await this.openAndWaitFor(this.grid); }

  async openForm() {
    await expect(async () => {
      await this.addNewBtn.click();
      await expect(this.submitBtn).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }

  group(label) {
    return this.card.locator('div[class*="col-md"]').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  field(label) { return this.group(label).locator('input, select, textarea').first(); }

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

  /**
   * Raise a request (admin view). Returns once the form has closed.
   * @param {{employee:string, type:'Late In'|'Early Out', date:string, time:string, reason:string}} r
   */
  async raise(r) {
    await this.openForm();
    await this.pickEmployee(r.employee);
    await this.field('Type').selectOption({ label: r.type });
    const date = this.field('Date');
    await date.fill(r.date);
    await date.blur();
    const time = this.field(r.type === 'Late In' ? 'Expected In' : 'Expected Out');
    await time.fill(r.time);
    await time.blur();
    await this.field('Reason').fill(r.reason);
    await this.field('Reason').blur();
    // The first click can be spent on the blur re-render; retry only while the form is still open.
    await expect(async () => {
      if (await this.submitBtn.isVisible()) await this.submitBtn.click();
      await expect(this.submitBtn).toBeHidden({ timeout: 5_000 });
    }).toPass();
  }

  row({ employee, date, reason }) {
    const cell = t => this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(t)}\\s*$`) });
    return this.grid.locator('tbody tr').filter({ has: cell(employee) }).filter({ has: cell(slashDate(date)) }).filter({ hasText: reason });
  }

  async rowData(r) {
    await expect(this.row(r)).toHaveCount(1);
    return rowToObject(this.grid, this.row(r));
  }

  async deleteRequest(r, reason = 'Removed by automation') {
    await this.row(r).locator('[data-bs-title="Delete request"]').click();
    const modal = this.page.locator('.modal.show').filter({ hasText: 'Delete Request' });
    await expect(modal).toBeVisible();
    await modal.locator('textarea').fill(reason);
    await modal.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(this.page.locator('.swal2-popup')).toContainText('Request deleted');
    await expect(this.row(r)).toHaveCount(0);
  }

  fieldError(label) {
    return this.group(label).locator('.validation-message, div.text-danger').filter({ hasText: /[A-Za-z]/ });
  }
}

module.exports = { LateEarlyRequestsPage };

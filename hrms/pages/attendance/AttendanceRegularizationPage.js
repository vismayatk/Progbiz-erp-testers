'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * /regularization — Attendance › Regularization (admin view).
 *
 * Verified on hrms-test, 22 Oct 2026 (the older RegularizationPage.js describes a previous layout):
 *  - "Add New" reveals the "Raise A Correction" card: Employee* (type-to-search "Search employee…",
 *    suggestions are buttons "Name [CODE]"), Date*, Type* (Missed Check In | Missed Check Out |
 *    Missed Check In and Check Out | Wrong Punch), In Time / Out Time (shown and starred per Type),
 *    Reason*, Attachment; header buttons "Cancel" / "Submit".
 *  - Field errors render as `div.text-danger` inside that field's group: "Select the employee",
 *    "Enter the in time", "Enter a reason".
 *  - Requests grid: Sl.No | Employee | Date | Raised On | Type | In | Out | Reason | Remark |
 *    Raised By | Status | Action; filters: "Search employee or reason...", status (-- All -- |
 *    Pending | Approved | Rejected | Sent Back), employee type-to-search, date pair, #page_size.
 *  - Pending rows carry icon links with data-bs-title "Track approval", "Approve", "Send Back",
 *    "Reject". Requests cannot be deleted from this page.
 *
 * NOT YET OBSERVED (handled defensively, see `_settlePopup`): whether Submit/Approve/Reject raise a
 * confirmation popup, and whether it asks for a remark.
 */
class AttendanceRegularizationPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'regularization');

    this.addNewBtn   = page.getByRole('button', { name: 'Add New' });
    this.card        = page.locator('.card').filter({ has: page.getByText('Raise a Correction')   /* CSS-capitalised on screen */ })
                           .filter({ has: page.getByRole('button', { name: 'Submit' }) });
    this.submitBtn   = this.card.getByRole('button', { name: 'Submit' });
    this.cancelBtn   = this.card.getByRole('button', { name: 'Cancel' });
    this.employee    = this.card.getByPlaceholder('Search employee…');
    this.date        = this._field(/Date/, 'input[type="date"]');
    this.type        = this._field(/Type/, 'select');
    this.inTime      = this._field(/In Time/, 'input[type="time"]');
    this.outTime     = this._field(/Out Time/, 'input[type="time"]');
    this.reason      = this._field(/Reason/, 'textarea');
    this.attachment  = this._field(/Attachment/, 'input[type="file"]');

    this.grid        = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Raised By' }) });
    this.gridRows    = this.grid.locator('tbody tr');
    this.search      = page.getByPlaceholder('Search employee or reason...');
    this.statusFilter = page.locator('.main-content select').filter({ has: page.locator('option', { hasText: 'Sent Back' }) });
    this.pageSize    = page.locator('#page_size');

    this.popup       = page.locator('.swal2-popup');
  }

  async open() {
    await this.openAndWaitFor(this.grid);
  }

  async openForm() {
    await this.addNewBtn.click();
    await expect(this.submitBtn, 'Raise A Correction form should open').toBeVisible();
  }

  /** Field group (`div.col-md-*`) whose label starts with `labelRe`. */
  group(labelRe) {
    return this.card.locator('div[class*="col-md"]').filter({
      has: this.page.locator('label', { hasText: new RegExp(`^\\s*${labelRe.source}`) }),
    });
  }

  /** The inline validation message of one field. */
  fieldError(labelRe) { return this.group(labelRe).locator('div.text-danger'); }

  async setValue(locator, value) {
    await locator.fill(value);
    await locator.blur();
    await expect(locator).toHaveValue(value);
  }

  async pickEmployee(label) {
    const code = label.match(/\[(.+)\]/)?.[1] || label;
    const option = this.group(/Employee/).locator('ul.dropdown-menu.show').getByRole('button', { name: label, exact: true });
    await expect(async () => {
      await this.employee.clear();
      await this.employee.pressSequentially(code, { delay: 50 });
      await expect(option).toBeVisible({ timeout: 3_000 });
    }).toPass();
    await option.click();
    await expect(this.employee).toHaveValue(label);
  }

  /**
   * Fill the correction form (does not submit).
   * @param {{employee?:string, date?:string, type?:string, inTime?:string, outTime?:string, reason?:string}} r
   */
  async fill(r) {
    if (r.employee) await this.pickEmployee(r.employee);
    if (r.date) await this.setValue(this.date, r.date);
    if (r.type) {
      await this.type.selectOption({ label: r.type });
      await expect(this.type.locator('option:checked')).toHaveText(r.type);
    }
    if (r.inTime !== undefined) await this.setValue(this.inTime, r.inTime);
    if (r.outTime !== undefined) await this.setValue(this.outTime, r.outTime);
    if (r.reason !== undefined) await this.setValue(this.reason, r.reason);
  }

  /** Submit and return once the request is listed (or throw with the app's popup text). */
  async submitRequest(r) {
    await this.submitBtn.click();
    await this._settlePopup(this.row(r));
    await this.expectStatus(r, 'Pending');
  }

  /** Row for one request: employee + date + type (+ reason, which the suite makes unique). */
  row({ employee, date, type, reason }) {
    let rows = this.gridRows
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(employee)}\\s*$`) }) })
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(slashDate(date))}\\s*$`) }) });
    if (type) rows = rows.filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(type)}\\s*$`) }) });
    if (reason) rows = rows.filter({ hasText: reason });
    return rows;
  }

  async rowData(r) {
    const row = this.row(r);
    await expect(row, 'exactly one matching request').toHaveCount(1);
    return rowToObject(this.grid, row);
  }

  /** Narrow the grid to the request (search by its unique reason) so pagination cannot hide it. */
  async findRequest(r) {
    await this.search.fill(r.reason);
    await this.search.blur();
    await expect(this.row(r)).toHaveCount(1);
  }

  async expectStatus(r, status) {
    await expect.poll(async () => {
      await this.findRequest(r).catch(() => {});
      if (await this.row(r).count() !== 1) return '(not listed)';
      return (await rowToObject(this.grid, this.row(r))).Status;
    }, { message: `request status for ${r.date} ${r.type}`, timeout: 30_000 }).toBe(status);
  }

  /** Click a row action icon ("Approve" | "Reject" | "Send Back" | "Track approval"). */
  async act(r, action, { remark } = {}) {
    await this.findRequest(r);
    await this.row(r).locator(`[data-bs-title="${action}"]`).click();
    await this._settlePopup(null, { remark });
  }

  /**
   * Handle an optional SweetAlert2 after an action: fill a remark field if it has one, accept a
   * confirmation, and fail with the popup text when it is an error.
   * @param {import('@playwright/test').Locator|null} doneWhen locator that proves success without a popup
   */
  async _settlePopup(doneWhen, { remark = 'Automation check' } = {}) {
    const target = doneWhen ? this.popup.or(doneWhen) : this.popup;
    const appeared = await target.first().waitFor({ state: 'visible', timeout: 10_000 }).then(() => true, () => false);
    if (!appeared || !(await this.popup.isVisible())) return;
    const icon = this.popup.locator('.swal2-icon-error, .swal2-icon-warning');
    const text = (await this.popup.innerText()).replace(/\s+/g, ' ');
    const input = this.popup.locator('.swal2-textarea, .swal2-input');
    if (await input.isVisible()) await input.fill(remark);
    if (await icon.first().isVisible() && !(await this.popup.locator('.swal2-cancel').isVisible())) {
      throw new Error(`Regularization popup reported a problem: ${text}`);
    }
    await this.popup.locator('.swal2-confirm').click();
    await expect(this.popup).toBeHidden();
  }

  // ── private ─────────────────────────────────────────────────────────────

  _field(labelRe, control) { return this.group(labelRe).locator(control); }
}

module.exports = { AttendanceRegularizationPage };

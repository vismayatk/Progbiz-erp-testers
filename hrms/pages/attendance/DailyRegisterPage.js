'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe } = require('./gridHelpers');
const { registerDate } = require('../../flows/attendanceDates');

/**
 * /attendance-report-pack — "Attendance Report Pack" (Reports › Attendance), Daily Register.
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  - Header: Report select (title="Report"; Daily Register = ATT-DAILY, Monthly Summary, Muster Roll,
 *    Absenteeism Trend, Late Login / Early Logout, Overtime Register, Regularization Log, Device
 *    Data), "Refresh", "Export", and a "Filter" link that opens #filterOffcanvas.
 *  - #filterOffcanvas: one `.mb-3` group per field — Report, Employee (type-to-search; suggestions
 *    are buttons "Name [CODE]" in `ul.dropdown-menu.show`), From, To (default: today), Branch,
 *    Department, Shift, Employee Type, User Level; "Clear Filter" / "Apply Filter".
 *  - Daily Register grid: Date (dd-Mon-yyyy) | Employee | Shift | Checked In | Checked Out | Status |
 *    Late Login | Early Logout | Worked | Break Time | OT (measured) | Approved OT.
 *  - Status values seen: Present, Absent, Half Day, No Shift Assigned. Empty state: "No records."
 */
class DailyRegisterPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'attendance-report-pack');

    this.reportSelect  = page.locator('.main-content select[title="Report"]');
    this.refreshBtn    = page.getByRole('button', { name: 'Refresh' });
    this.exportBtn     = page.getByRole('button', { name: 'Export' });
    this.filterLink    = page.locator('[data-bs-target="#filterOffcanvas"]');
    this.panel         = page.locator('#filterOffcanvas');
    this.employee      = this._field('Employee', 'input[type="text"]');
    this.employeeOpts  = this._group('Employee').locator('ul.dropdown-menu.show');
    this.from          = this._field('From', 'input[type="date"]');
    this.to            = this._field('To', 'input[type="date"]');
    this.branch        = this._field('Branch', 'select');
    this.department    = this._field('Department', 'select');
    this.shift         = this._field('Shift', 'select');
    this.clearBtn      = this.panel.getByRole('button', { name: 'Clear Filter' });
    this.applyBtn      = this.panel.getByRole('button', { name: 'Apply Filter' });

    this.grid          = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'OT (measured)' }) });
    this.gridRows      = this.grid.locator('tbody tr');
    this.empty         = page.locator('.main-content').getByText('No records.', { exact: true });
  }

  async open() {
    await this.openAndWaitFor(this.reportSelect);
    await expect(this.reportSelect).toHaveValue('ATT-DAILY');
  }

  async openFilters() {
    await this.filterLink.click();
    await expect(this.applyBtn).toBeVisible();
  }

  async setValue(locator, value) {
    await locator.fill(value);
    await locator.blur();
    await expect(locator).toHaveValue(value);
  }

  /** Pick one employee from the type-to-search box. */
  async pickEmployee(label) {
    const code = label.match(/\[(.+)\]/)?.[1] || label;
    const option = this.employeeOpts.getByRole('button', { name: label, exact: true });
    // The suggestion list renders after the debounced search; retype until it shows the option.
    await expect(async () => {
      await this.employee.clear();
      await this.employee.pressSequentially(code, { delay: 50 });
      await expect(option).toBeVisible({ timeout: 3_000 });
    }).toPass();
    await option.click();
    await expect(this.employee).toHaveValue(label);
  }

  /**
   * Apply a Daily Register filter and wait until the grid shows this query (rows or "No records.").
   * @param {{employee?:string, from:string, to?:string, shift?:string}} f
   */
  async filter({ employee, from, to = from, shift }) {
    await this.openFilters();
    if (employee) await this.pickEmployee(employee);
    await this.setValue(this.from, from);
    await this.setValue(this.to, to);
    if (shift) await this.shift.selectOption({ label: shift });
    await this.applyBtn.click();
    await expect(this.panel).not.toHaveClass(/\bshow\b/);
    await expect.poll(() => this._gridMatches({ employee, from, to, shift }), {
      message: 'Daily Register should reflect the applied filter', timeout: 30_000,
    }).toBe(true);
  }

  async clearFilters() {
    await this.openFilters();
    await this.clearBtn.click();
  }

  /** Row for one employee-day. */
  row(employee, iso) {
    return this.gridRows
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(registerDate(iso))}\\s*$`) }) })
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(employee)}\\s*$`) }) });
  }

  async rowData(employee, iso) {
    const r = this.row(employee, iso);
    await expect(r, `Daily Register should have one row for ${employee} on ${iso}`).toHaveCount(1);
    return rowToObject(this.grid, r);
  }

  /** Wait until the row shows the given column values (engine output can lag the punches). */
  async expectRow(employee, iso, expected) {
    await expect.poll(async () => {
      if (await this.row(employee, iso).count() !== 1) return null;
      const data = await rowToObject(this.grid, this.row(employee, iso));
      return Object.fromEntries(Object.keys(expected).map(k => [k, data[k]]));
    }, { message: `Daily Register row ${employee} ${iso}`, timeout: 30_000 }).toEqual(expected);
  }

  async headerTexts() {
    return (await this.grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean);
  }

  /** Click Export and return the Playwright Download. */
  async export() {
    const [download] = await Promise.all([this.page.waitForEvent('download'), this.exportBtn.click()]);
    return download;
  }

  // ── private ─────────────────────────────────────────────────────────────

  _group(label) {
    return this.panel.locator('.mb-3').filter({
      has: this.page.locator('label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*$`) }),
    });
  }

  _field(label, control) { return this._group(label).locator(control); }

  async _gridMatches({ employee, from, to, shift }) {
    if (await this.empty.isVisible()) return true;
    const n = await this.gridRows.count();
    if (!n) return false;   // still rendering
    const MON = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
    for (let i = 0; i < n; i++) {
      const r = await rowToObject(this.grid, this.gridRows.nth(i));
      const [dd, mon, yyyy] = (r.Date || '').split('-');
      const iso = `${yyyy}-${MON[mon]}-${dd}`;
      if (iso < from || iso > to) return false;
      if (employee && r.Employee !== employee) return false;
      if (shift && r.Shift !== shift) return false;
    }
    return true;
  }
}

module.exports = { DailyRegisterPage };

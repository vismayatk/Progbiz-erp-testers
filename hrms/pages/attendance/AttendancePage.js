'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { columnIndex, rowToObject, escapeRe } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * /attendance-log — the Attendance register ("Attendance Report", breadcrumb HRMS › Attendance Log).
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  - Card "Attendance Log" with a header "Filter" button that reveals #filterContent:
 *    Branch, Department, Employee Code (#employeecode), Mobile Number, Employee Name, Email,
 *    Country, Profession, From Date, End Date (both default to today) + "Close" / "Filter".
 *  - Grid: SL.No | Employee Code | Employee Name | Date (dd/mm/yyyy) | Period | Employee Status |
 *    Entry Time | Exit Time | Worked Hours (decimal) | Over Time Hours | Balance Working Hours |
 *    Must Work Hour | Fixed Hours | Total Hours | Session Details (eye icon).
 *  - Statuses seen: Duty, Absent, Holiday, Approved Leave. Rows are not sorted by date and the
 *    grid has no pagination (a company-wide query returned exactly 106 rows twice).
 *  - Session Details opens dialog "Employee Attendance Punch Details":
 *    Check In Time | Check Out Time | Session Worked Minutes, plus "Regenerate".
 *  - Text inputs bind on `change` (Blazor): the value must be committed (blur) before "Filter".
 */
class AttendancePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'attendance-log');

    this.heading        = page.getByText('Attendance Report', { exact: true });
    this.grid           = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Session Details' }) });
    this.gridRows       = this.grid.locator('tbody tr');
    this.showFilterBtn  = page.locator('.main-content .card-header').getByRole('button', { name: 'Filter' });

    // Inline filter panel (verified id #filterContent; hidden until the header "Filter" is clicked).
    this.filterCard     = page.locator('#filterContent');
    this.employeeCode   = this.filterCard.getByLabel('Employee Code', { exact: true });
    this.employeeName   = this.filterCard.getByLabel('Employee Name', { exact: true });
    this.email          = this.filterCard.getByLabel('Email', { exact: true });
    this.mobile         = this.filterCard.getByLabel('Mobile Number', { exact: true });
    this.fromDate       = this._byLabel(/^From Date$/, 'input[type="date"]');
    this.endDate        = this._byLabel(/^End Date$/, 'input[type="date"]');
    this.branch         = this._byLabel(/^Branch$/, 'select');
    this.department     = this._byLabel(/^Department$/, 'select');
    this.applyFilterBtn = this.filterCard.getByRole('button', { name: 'Filter' });
    this.closeFilterBtn = this.filterCard.getByRole('button', { name: 'Close' });

    this.punchDialog    = page.getByRole('dialog').filter({ hasText: 'Employee Attendance Punch Details' });
  }

  async open() {
    await this.openAndWaitFor(this.grid);
  }

  async openFilters() {
    if (await this.employeeCode.isVisible()) return;
    await this.showFilterBtn.click();
    await expect(this.employeeCode, 'filter card should open').toBeVisible();
  }

  /** fill + blur so Blazor's change-binding commits the value before Filter is clicked. */
  async setValue(locator, value) {
    await locator.fill(value);
    await locator.blur();
    await expect(locator).toHaveValue(value);
  }

  /**
   * Apply the register filter. Only the given criteria are set; others are cleared.
   * @param {{code?:string, name?:string, from:string, to?:string}} f ISO dates
   */
  async filter({ code = '', name = '', from, to = from }) {
    await this.openFilters();
    await this.setValue(this.employeeCode, code);
    await this.setValue(this.employeeName, name);
    await this.setValue(this.fromDate, from);
    await this.setValue(this.endDate, to);
    // Wait for the grid to reflect THIS query: every row must match the criteria (or none exist).
    await this.applyFilterBtn.click();
    await expect.poll(async () => this._gridMatches({ code, name, from, to }), {
      message: 'register grid should show only rows for the applied filter',
      timeout: 30_000,
    }).toBe(true);
  }

  /** Row for one employee-day (by code + dd/mm/yyyy). */
  row(code, iso) {
    return this.gridRows
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(code)}\\s*$`) }) })
      .filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(slashDate(iso))}\\s*$`) }) });
  }

  /** The row as {Employee Code, Date, Entry Time, …}. */
  async rowData(code, iso) {
    const r = this.row(code, iso);
    await expect(r, `register should contain exactly one row for ${code} on ${iso}`).toHaveCount(1);
    return rowToObject(this.grid, r);
  }

  async headerTexts() {
    return (await this.grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean);
  }

  /** Open Session Details for one employee-day and return the dialog rows. */
  async openPunchDetails(code, iso) {
    const r = this.row(code, iso);
    const idx = await columnIndex(this.grid, 'Session Details');
    await r.locator('td').nth(idx).getByRole('link').click();
    await expect(this.punchDialog).toBeVisible();
    const table = this.punchDialog.locator('table');
    await expect(table.locator('tbody tr').first()).toBeVisible();
    const rows = table.locator('tbody tr');
    const out = [];
    for (let i = 0; i < await rows.count(); i++) out.push(await rowToObject(table, rows.nth(i)));
    return out;
  }

  async closePunchDetails() {
    await this.page.keyboard.press('Escape');
    await expect(this.punchDialog).toBeHidden();
  }

  // ── private ─────────────────────────────────────────────────────────────

  /** Control that shares its parent element with a label (filter card fields have no `for`). */
  _byLabel(labelRe, control) {
    const re = new RegExp(`^\\s*(?:${labelRe.source.replace(/^\^|\$$/g, '')})\\s*[*:]?\\s*$`);   // "Branch :" has a colon
    return this.filterCard.locator('label', { hasText: re }).locator('xpath=..').locator(control);
  }

  /** True when the grid has no rows or every row matches the filter. */
  async _gridMatches({ code, name, from, to }) {
    const rows = await this.gridRows.count();
    if (!rows) return true;
    const codeIdx = await columnIndex(this.grid, 'Employee Code');
    const nameIdx = await columnIndex(this.grid, 'Employee Name');
    const dateIdx = await columnIndex(this.grid, 'Date');
    const cells = await this.gridRows.evaluateAll((trs, idx) => trs.map(tr => idx.map(i => (tr.cells[i]?.innerText || '').trim())),
      [codeIdx, nameIdx, dateIdx]);
    const toIso = s => s.split('/').reverse().join('-');
    return cells.every(([c, n, dt]) =>
      (!code || c === code) &&
      (!name || n.toLowerCase().includes(name.toLowerCase())) &&
      toIso(dt) >= from && toIso(dt) <= to);
  }
}

module.exports = { AttendancePage };

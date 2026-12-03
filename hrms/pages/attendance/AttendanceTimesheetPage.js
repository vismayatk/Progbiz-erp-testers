'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * Attendance › Timesheet (/timesheet) — "Daily Clocked Hours Vs Task Hours".
 * (The older TimesheetPage.js serves the read-only interaction suite and is left unchanged.)
 *
 * Verified on hrms-test, 24 Oct 2026:
 *  - Grid: Sl.No | Date (dd/mm/yyyy) | Employee ("Name [CODE]") | Shift | Status | Clocked Hours |
 *    Task Hrs | Tasks; a second table (Project | Task | Start | End | Duration) shows the task
 *    activity of the selected row ("No task activity." when none). Newest date first, paginated.
 *  - Search "Search employee..."; Filter → #filterOffcanvas: Employee (type-ahead), Department,
 *    From Date (default: first of the month), To Date (default: today).
 */
class AttendanceTimesheetPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'timesheet');
    this.grid       = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Clocked Hours' }) });
    this.rows       = this.grid.locator('tbody tr');
    this.taskTable  = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Duration' }) });
    this.filterLink = page.locator('[data-bs-target="#filterOffcanvas"]');
    this.panel      = page.locator('#filterOffcanvas');
  }

  async open() { await this.openAndWaitFor(this.grid); }

  group(label) {
    return this.panel.locator('.mb-3').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*$`) }),
    });
  }

  fromDate() { return this.group('From Date').locator('input[type="date"]'); }
  toDate() { return this.group('To Date').locator('input[type="date"]'); }

  async filter({ employee, from, to = from }) {
    await expect(async () => {
      await this.filterLink.click();
      await expect(this.fromDate()).toBeVisible({ timeout: 2_000 });
    }).toPass();
    if (employee) {
      const input = this.group('Employee').locator('input[type="text"]');
      const code = employee.match(/\[(.+)\]/)?.[1] || employee;
      const option = this.group('Employee').locator('ul.dropdown-menu.show').getByRole('button', { name: employee, exact: true });
      await expect(async () => {
        await input.clear();
        await input.pressSequentially(code, { delay: 50 });
        await expect(option).toBeVisible({ timeout: 3_000 });
      }).toPass();
      await option.click();
    }
    for (const [loc, v] of [[this.fromDate(), from], [this.toDate(), to]]) {
      await loc.fill(v);
      await loc.blur();
      await expect(loc).toHaveValue(v);
    }
    await this.panel.getByRole('button', { name: 'Apply Filter' }).click();
    await expect(this.panel).not.toHaveClass(/\bshow\b/);
  }

  row(employee, iso) {
    const cell = t => this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(t)}\\s*$`) });
    return this.rows.filter({ has: cell(employee) }).filter({ has: cell(slashDate(iso)) });
  }

  async rowData(employee, iso) {
    await expect(this.row(employee, iso)).toHaveCount(1);
    return rowToObject(this.grid, this.row(employee, iso));
  }

  async headers() {
    return (await this.grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean);
  }
}

module.exports = { AttendanceTimesheetPage };

'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe } = require('./gridHelpers');

/**
 * Reports › Attendance Report Pack (/attendance-report-pack) — every report in the pack.
 * DailyRegisterPage keeps the Daily-Register-specific helpers; this object covers the others.
 *
 * Verified on hrms-test, 24 Oct 2026 (header select title="Report"):
 *   ATT-DAILY       Daily Register            (From/To)
 *   ATT-MONTHLY     Monthly Summary           (Month/Year)  Employee | Present | Absent | Half | LOP | Approved OT | Late Marks | Early Exits
 *   ATT-MUSTER      Muster Roll               (Month/Year)  Employee | 1 … <days in month>; codes in the Legend
 *   ATT-ABSENTEEISM Absenteeism Trend         (Month/Year)  Dept | Employees | Present | Absent | LOP | Absent %
 *   ATT-LATE        Late Login / Early Logout (From/To)     Date | Employee | Shift | Checked In | Checked Out | Late Login | Early Logout | Penalty | Request
 *   ATT-OT          Overtime Register         (From/To)     Date | Employee | Shift | OT | Eligible | Payout | Status | Exported
 *   ATT-REGULAR     Regularization Log        (From/To)     Date | Employee | Type | Req In | Req Out | Status | Reason
 *   ATT-DEVICE      Device Data               (From/To + Punch Source: Biometric Device / Mobile App / Screen Tracker)
 *                   Punch Time | Sync Time | Employee | Source | Device | Type | Processed | Rejected | Location | Latitude | Longitude | Selfie
 *   Generated punches appear in Device Data as Source "System", Device "TESTGEN", Type "Check In"/"Check Out".
 *   Muster Roll legend: P Present, A Absent, HD Half Day, H Holiday, UH Unpaid Holiday, W Weekly Off,
 *   LP Loss of Pay, NS No Shift Assigned, NE Not Employed, - No record.
 *   Month/Year reports do not render a table until they have data ("— <Month Year>" title only).
 */
class ReportPackPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'attendance-report-pack');
    this.reportSelect = page.locator('.main-content select[title="Report"]');
    this.filterLink   = page.locator('[data-bs-target="#filterOffcanvas"]');
    this.panel        = page.locator('#filterOffcanvas');
    this.applyBtn     = this.panel.getByRole('button', { name: 'Apply Filter' });
    this.table        = page.locator('.main-content table').first();
    this.rows         = this.table.locator('tbody tr');
    this.empty        = page.locator('.main-content').getByText('No records.', { exact: true });
    // Smallest element holding the whole legend ("Legend: P Present A Absent …").
    this.legend       = page.locator('.main-content').getByText(/Legend:\s*P\s+Present/);
  }

  async open() { await this.openAndWaitFor(this.reportSelect); }

  async selectReport(code) {
    await this.reportSelect.selectOption(code);
    await expect(this.reportSelect).toHaveValue(code);
  }

  group(label) {
    return this.panel.locator('.mb-3').filter({
      has: this.page.locator('label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*$`) }),
    });
  }

  async pickEmployee(label) {
    const input = this.group('Employee').locator('input[type="text"]');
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

  async _date(label, iso) {
    const c = this.group(label).locator('input[type="date"]');
    await c.fill(iso);
    await c.blur();
    await expect(c).toHaveValue(iso);
  }

  /**
   * @param {{employee?:string, from?:string, to?:string, month?:string, year?:number|string, source?:string}} f
   */
  async filter(f) {
    await expect(async () => {
      await this.filterLink.click();
      await expect(this.applyBtn).toBeVisible({ timeout: 2_000 });
    }).toPass();
    if (f.employee) await this.pickEmployee(f.employee);
    if (f.from) await this._date('From', f.from);
    if (f.to) await this._date('To', f.to);
    if (f.month) await this.group('Month').locator('select').selectOption({ label: f.month });
    if (f.year) {
      const y = this.group('Year').locator('input');
      await y.fill(String(f.year));
      await y.blur();
    }
    if (f.source) await this.group('Punch Source').locator('select').selectOption({ label: f.source });
    await this.applyBtn.click();
    await expect(this.panel).not.toHaveClass(/\bshow\b/);
  }

  async headers() {
    await expect(this.table).toBeVisible();
    return (await this.table.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean);
  }

  /** All rows as objects keyed by header (waits until rows or "No records." render). */
  async rowObjects() {
    await expect(this.rows.first().or(this.empty)).toBeVisible();
    if (await this.empty.isVisible()) return [];
    const out = [];
    for (let i = 0; i < await this.rows.count(); i++) out.push(await rowToObject(this.table, this.rows.nth(i)));
    return out;
  }

  async punchSourceOptions() {
    return (await this.group('Punch Source').locator('select option').allInnerTexts()).map(t => t.trim());
  }
}

module.exports = { ReportPackPage };

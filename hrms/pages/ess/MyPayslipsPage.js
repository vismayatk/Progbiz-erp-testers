'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace/payslips — "Self Service Payslips" (My Pay): read-only view of the
 * employee's monthly payslips as produced by admin /employee-salary-process.
 * Redesigned build (re-synced 2026-12): a "Payslips / Salary Breakup / Revision
 * History" tabbed hub. The Payslips tab holds a Year filter and the grid:
 * Period | Paid Days | Gross | Deductions | Net Pay | Status | Actions
 * (empty state "No payslips yet"). PDF download is now available ("download the
 * PDF" action), so the old "not yet available" footnote is gone.
 * Entirely read-only — the Year filter only re-queries.
 */
class MyPayslipsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/payslips');

    // Year filter (labelled "Year" on the redesigned Payslips tab).
    this.yearInput = this.main.locator('input[type="number"], select')
                         .filter({ hasNot: page.locator('option[value="0"]') }).first();
    this.showBtn   = this.button('Show');   // present on some builds; filter auto-applies otherwise
  }

  /** Re-query payslips for a year (read-only). Tolerant of the auto-applying filter. */
  async showYear(year) {
    await this.yearInput.fill(String(year)).catch(() => {});
    if (await this.showBtn.count()) await this.showBtn.click().catch(() => {});
    await this.waitReady();
  }

  /** True when the documented empty state ("No payslips yet") is showing. */
  hasNoPayslips() { return this.containsText('No payslips yet'); }

  /** True when a PDF download action is offered (replaces the old "not yet available" footnote). */
  hasPdfFootnote() { return this.containsText('download the PDF'); }

  /** Payslip row count (the empty state renders as a single message row). */
  rowCount() { return this.gridRows.count(); }
}

module.exports = { MyPayslipsPage };

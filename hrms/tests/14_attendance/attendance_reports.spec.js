'use strict';

/**
 * Attendance › reports and export (Reports › Attendance › Daily Register).
 * Read-only: headers, empty state and Clear Filter defaults (no attendance is created).
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { DailyRegisterPage } = require('../../pages/attendance/DailyRegisterPage');
const { todayIn } = require('../../flows/attendanceDates');

const { employee, dates, headers, messages, BUSINESS_TZ } = data;

test.describe('Attendance reports', () => {
  test.describe.configure({ mode: 'parallel' });

  test('RPT-01 Daily Register headers and the empty state for a period without attendance', async ({ page }) => {
    const report = new DailyRegisterPage(page);
    await report.open();
    await test.step('Load a range that has rows, so the empty state below is provably fresh', async () => {
      await report.filter({ employee: employee.label, from: data.knownDataRange.from, to: data.knownDataRange.to });
      await expect(report.gridRows.first(), 'precondition: the known-data range has rows').toBeVisible();
      expect(await report.headerTexts()).toEqual(headers.dailyRegister);
    });
    await report.filter({ employee: employee.label, from: dates.beforeJoining });
    await expect(report.empty).toHaveText(messages.reports.empty);
    await expect(report.gridRows.filter({ has: page.locator('td', { hasText: employee.label }) })).toHaveCount(0);
  });

  test('RPT-03 Clear Filter restores the defaults (all employees, today in the business timezone)', async ({ page }) => {
    const report = new DailyRegisterPage(page);
    await report.open();
    await report.filter({ employee: employee.label, from: dates.beforeJoining });
    await report.clearFilters();
    const today = todayIn(BUSINESS_TZ);
    await expect(report.employee).toHaveValue('');
    await expect(report.from).toHaveValue(today);
    await expect(report.to).toHaveValue(today);
  });
});

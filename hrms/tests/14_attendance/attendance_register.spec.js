'use strict';

/**
 * Attendance › register (/attendance-log) — grid, filter controls, empty state, and the shift
 * timing the register is judged against. Read-only: no attendance is created.
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { AttendancePage } = require('../../pages/attendance/AttendancePage');
const { ShiftsPage } = require('../../pages/attendance/ShiftsPage');

const { employee, dates, shifts, headers } = data;

test.describe('Attendance register', () => {
  test.describe.configure({ mode: 'parallel' });

  test('REG-01 register opens with its filter controls and grid headers', async ({ page }) => {
    const reg = new AttendancePage(page);
    await reg.open();
    await expect(reg.heading).toBeVisible();
    expect(await reg.headerTexts()).toEqual(headers.register);

    await reg.openFilters();
    for (const field of [reg.employeeCode, reg.employeeName, reg.email, reg.mobile, reg.fromDate, reg.endDate, reg.branch, reg.department]) {
      await expect(field).toBeVisible();
    }
    await expect(reg.applyFilterBtn).toBeEnabled();
  });

  test('REG-03 a period without attendance shows an empty grid (not an error)', async ({ page }) => {
    const reg = new AttendancePage(page);
    await reg.open();
    await test.step('Load a range that has rows, so the empty result below is provably fresh', async () => {
      await reg.filter({ code: employee.code, from: data.knownDataRange.from, to: data.knownDataRange.to });
      await expect(reg.gridRows.first(), 'precondition: the known-data range has rows').toBeVisible();
    });
    await reg.filter({ code: employee.code, from: dates.beforeJoining });
    await expect(reg.gridRows).toHaveCount(0);
  });

  test('REG-06 the shifts list shows the scenario shift with its documented timing', async ({ page }) => {
    const shiftsPage = new ShiftsPage(page);
    await shiftsPage.openAndWaitFor(shiftsPage.searchInput);
    await shiftsPage.searchInput.fill(shifts.day.name);
    await shiftsPage.searchInput.press('Enter');
    const row = page.locator('.main-content table tbody tr')
      .filter({ has: page.locator('td', { hasText: new RegExp(`^\\s*${shifts.day.name}\\s*$`) }) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(shifts.day.timing);
  });
});

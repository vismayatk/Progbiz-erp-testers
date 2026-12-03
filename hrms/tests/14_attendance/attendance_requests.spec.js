'use strict';

/**
 * Attendance › Late In / Early Out requests, Overtime claims and Finalization — the parts that
 * can be verified without leaving records behind (forms, validation, page contracts).
 * Raising, approving and finalizing need attendance days, which the suite does not create
 * (README → Not automated).
 */
const { test, expect } = require('../../fixtures/attendanceFixtures');
const { LateEarlyRequestsPage } = require('../../pages/attendance/LateEarlyRequestsPage');
const { OvertimeQueuePage } = require('../../pages/attendance/OvertimeQueuePage');
const { BasePage } = require('../../pages/BasePage');
const { BUSINESS_TZ } = require('../../data/attendanceData');
const { todayIn } = require('../../flows/attendanceDates');

test.describe('Attendance requests and finalization', () => {
  test.describe.configure({ mode: 'parallel' });

  test('LER-01 late/early request form: fields, today as default date, required messages', async ({ page }) => {
    const req = new LateEarlyRequestsPage(page);
    await req.open();
    await expect(req.note).toBeVisible();
    expect((await req.grid.locator('thead th').allInnerTexts()).map(t => t.trim()))
      .toEqual(['Sl.No', 'Employee', 'Date', 'Raised On', 'Type', 'Expected', 'Reason', 'Remark', 'Raised By', 'Status', 'Approval', 'Action']);

    await req.openForm();
    await expect(req.group('Type').locator('select option')).toHaveText(['Late In', 'Early Out']);
    await expect(req.group('Date').locator('input[type="date"]')).toHaveValue(todayIn(BUSINESS_TZ));
    await req.submitBtn.click();
    await expect(req.fieldError('Expected In')).toHaveText('Enter the expected time');
    await expect(req.fieldError('Reason')).toHaveText('Enter the reason for the request');
  });

  test('OTA-01 manual overtime claim: required messages per field', async ({ page }) => {
    const ot = new OvertimeQueuePage(page);
    await ot.open();
    await ot.openAdd();
    await expect(ot.group('Date').locator('input[type="date"]')).toHaveValue(todayIn(BUSINESS_TZ));
    await ot.saveBtn.click();
    await expect(ot.fieldError('Employee')).toHaveText('Choose the employee who worked the overtime');
    await expect(ot.fieldError('Start Time')).toHaveText('Enter the time the overtime started');
    await expect(ot.fieldError('End Time')).toHaveText('Enter the time the overtime ended');
    await ot.close();
  });

  test('FIN-01 finalization page: runs grid and the Start / Refresh form (nothing is run)', async ({ page }) => {
    const fin = new BasePage(page, 'attendance-finalization');
    const grid = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Pending' }) });
    await fin.openAndWaitFor(grid);
    expect((await grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['Sl.No', 'Period', 'Scope', 'Target', 'Pending', 'Status', 'Action']);
    await expect(page.getByRole('button', { name: 'Check & Update Absences' })).toBeVisible();

    const addNew = page.getByRole('button', { name: 'Add New' });
    const card = page.locator('.main-content .card').filter({ has: page.getByRole('button', { name: 'Start / Refresh' }) });
    await expect(async () => {
      await addNew.click();
      await expect(card).toBeVisible({ timeout: 2_000 });
    }).toPass();
    const labelled = label => card.locator('div[class*="col"]').filter({ has: page.locator(':scope > label', { hasText: new RegExp(`^\\s*${label}\\s*\\*?\\s*$`) }) });
    await expect(labelled('Scope').locator('select option')).toHaveText(['Company', 'Branch', 'Department', 'Employee']);
    await expect(labelled('Year').locator('select option')).toContainText(['2026', '2027']);
    await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toBeHidden();
  });
});

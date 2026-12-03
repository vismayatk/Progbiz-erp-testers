'use strict';

/**
 * Attendance-related pages around the core module:
 *   Timesheet (/timesheet) — columns and the default period.
 *   My Workspace › Attendance / Shift / Locations — page contract for the SIGNED-IN user
 *     (read-only; the suite never raises a request from ESS).
 *   Leave ↔ Attendance Sync and Comp-Off Approval — page contract only; "Recalculate period"
 *     and bulk approve/reject are never clicked.
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { AttendanceTimesheetPage } = require('../../pages/attendance/AttendanceTimesheetPage');
const { EssAttendancePage } = require('../../pages/ess/EssAttendancePage');
const { BasePage } = require('../../pages/BasePage');
const { todayIn } = require('../../flows/attendanceDates');

const { BUSINESS_TZ } = data;

test.describe('Timesheet', () => {
  test.describe.configure({ mode: 'parallel' });

  test('TSH-01 columns and the default period (first of the month → today, business timezone)', async ({ page }) => {
    const ts = new AttendanceTimesheetPage(page);
    await ts.open();
    expect(await ts.headers()).toEqual(['Sl.No', 'Date', 'Employee', 'Shift', 'Status', 'Clocked Hours', 'Task Hrs', 'Tasks']);
    const today = todayIn(BUSINESS_TZ);
    await expect(ts.fromDate()).toHaveValue(`${today.slice(0, 8)}01`);
    await expect(ts.toDate()).toHaveValue(today);
  });
});

test.describe('My Workspace — attendance (signed-in user)', () => {
  test.describe.configure({ mode: 'parallel' });

  test('ESS-01 dashboard shows today and this month for the signed-in user', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    for (const t of ['Dashboard', 'Requests', 'Calendar', 'History', 'Device Data']) await expect(ess.tab(t)).toBeVisible();
    await expect(ess.todayCard).toBeVisible();
    await expect(ess.monthCard).toBeVisible();
    for (const label of ['Present Days', 'Absent Days', 'Late Marks']) {
      await expect(page.locator('.main-content').getByText(label, { exact: true })).toBeVisible();
    }
    await expect(ess.addRequestBtn).toBeVisible();
  });

  test('ESS-02 history columns and status filter options', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    await ess.goToTab('History');
    await expect(ess.historyTable).toBeVisible();
    expect((await ess.historyTable.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['Date', 'Shift', 'In', 'Out', 'Worked', 'Late', 'Early', 'Status']);
    expect(await ess.optionsOf(ess.visibleSelectWith('Weekly Off')))
      .toEqual(['All', 'Present', 'Absent', 'Half Day', 'Leave', 'Holiday', 'Weekly Off', 'LOP', 'No Shift Assigned']);
  });

  test('ESS-03 device-data columns and filters', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    await ess.goToTab('Device Data');
    await expect(ess.deviceTable).toBeVisible();
    expect((await ess.deviceTable.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['Punch Time', 'Type', 'Source', 'Device', 'Location', 'Status', 'Sync Time', 'Selfie']);
    expect(await ess.optionsOf(ess.visibleSelectWith('Screen Tracker'))).toEqual(['All', 'Biometric Device', 'Mobile App', 'Screen Tracker']);
    expect(await ess.optionsOf(ess.visibleSelectWith('Check Out'))).toEqual(['All', 'Check In', 'Check Out']);
    expect(await ess.optionsOf(ess.visibleSelectWith('Accepted'))).toEqual(['All', 'Accepted', 'Rejected', 'Pending']);
  });

  test('ESS-04 calendar legend and month navigation', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    await ess.goToTab('Calendar');
    const legend = ['Present', 'Absent', 'Half Day', 'Leave', 'Holiday', 'Weekly Off', 'LOP', 'No Shift Assigned', 'Not Employed'];
    for (const l of legend) {
      // Legend labels also appear inside day cells, so check presence by count, not one element.
      await expect.poll(() => page.locator('.main-content').getByText(l, { exact: true }).filter({ visible: true }).count(), l).toBeGreaterThan(0);
    }
    const title = await ess.calendarTitle().innerText();
    await ess.prevMonthBtn.click();
    await expect(ess.calendarTitle()).not.toHaveText(title);
    await ess.nextMonthBtn.click();
    await expect(ess.calendarTitle()).toHaveText(title);
  });

  test('ESS-05 My Shift and My Locations render one of their documented states', async ({ page }) => {
    const shiftPage = new BasePage(page, 'ess/my-shift');
    await shiftPage.openAndWaitFor(page.getByText('My Shift', { exact: true }).first());
    await expect(page.getByText('Loading your shift…'), 'the shift finishes loading').toBeHidden();
    // Either the documented "no shift" state, or a shift card (layout of the assigned state not yet observed).
    await expect(page.getByText('No shift is assigned to you').or(page.locator('.main-content .card')).first()).toBeVisible();

    const locPage = new BasePage(page, 'ess/locations');
    const none = page.getByText('No work locations yet');
    const list = page.locator('.main-content table');
    await locPage.openAndWaitFor(none.or(list).first());
    await expect(page.getByRole('button', { name: 'Add Location' })).toBeVisible();
  });
});

test.describe('Leave ↔ Attendance and Comp-Off (page contracts)', () => {
  test.describe.configure({ mode: 'parallel' });

  test('SYN-01 sync page: columns, LOP note and filters (Recalculate is never clicked)', async ({ page }) => {
    const sync = new BasePage(page, 'leave-attendance-sync');
    const grid = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Sync status' }) });
    await sync.openAndWaitFor(grid);
    expect((await grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['Leave Ref', 'Employee', 'Dates', 'Attendance rows', 'LOP', 'Sync status']);
    await expect(page.getByText(/LOP days carry IsLOP\s*=\s*1 on the attendance row and flow to payroll at finalization/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Recalculate period' })).toBeVisible();

    const panel = page.locator('#syncFilterOffcanvas');
    const status = panel.locator('.mb-3').filter({ has: page.locator('label', { hasText: /^\s*Sync status\s*$/ }) }).locator('select');
    expect((await status.locator('option').allInnerTexts()).map(t => t.trim())).toEqual(['All', 'Approved (Synced)', 'Reversed', 'Withdrawn']);
  });

  test('CMP-01 comp-off approval: tabs, bulk actions and columns', async ({ page }) => {
    const comp = new BasePage(page, 'comp-off-approval');
    const grid = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Worked On' }) });
    await comp.openAndWaitFor(grid);
    for (const t of [/^All \d+$/, /^Specific Date \d+$/, /^For Later \d+$/, /^Via Leave Request \d+$/]) {
      await expect(page.getByRole('button', { name: t })).toBeVisible();
    }
    for (const b of ['Approve Selected', 'Reject Selected']) await expect(page.getByRole('button', { name: b })).toBeVisible();
    expect((await grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['SL.No', 'Employee Name', 'Request Type', 'Worked On', 'Days', 'Leave Date', 'Expires', 'Status', 'Action']);
  });
});

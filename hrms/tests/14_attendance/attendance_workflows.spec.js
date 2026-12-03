'use strict';

/**
 * Attendance workflows — safe checks (observed 2 Nov 2026):
 *   Late In / Early Out request form — Early Out asks for the expected out time.
 *   Fill Roster Gap — validation only (a gap fill is permanent, so it is never submitted).
 *   Reprocess Attendance — validation and a one-employee Preview ("Run Reprocess" is never clicked).
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { LateEarlyRequestsPage } = require('../../pages/attendance/LateEarlyRequestsPage');
const { RosterPage } = require('../../pages/attendance/RosterPage');
const { ReprocessPage } = require('../../pages/attendance/ReprocessPage');
const { RUN_TAG } = require('../../data/naming');
const { todayIn } = require('../../flows/attendanceDates');

const { employee, BUSINESS_TZ, reprocessPreview } = data;

function yesterdayIn(tz) {
  const [y, m, d] = todayIn(tz).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

test.describe('Late In / Early Out — request form', () => {
  test.describe.configure({ mode: 'parallel' });

  test('LER-03 choosing Early Out asks for the expected out time', async ({ page }) => {
    const req = new LateEarlyRequestsPage(page);
    await req.open();
    await req.openForm();
    await req.field('Type').selectOption({ label: 'Early Out' });
    await expect(req.group('Expected Out').locator('label')).toHaveText(/Expected Out\s*\*/);
    await expect(req.group('Expected In')).toHaveCount(0);
  });
});

test.describe('Fill Roster Gap and Reprocess — safe checks', () => {
  test.describe.configure({ mode: 'parallel' });

  test('ROS-09 Fill Roster Gap reports every required field and only allows past dates', async ({ page }) => {
    const roster = new RosterPage(page);
    await roster.open();
    await roster.openFillGap();
    const card = roster.gapCard;
    await card.getByRole('button', { name: 'Fill Gap' }).click();
    const err = l => roster.group(card, l).locator('.validation-message');
    await expect(err('Employee')).toHaveText('Select the employee');
    await expect(err('Shift')).toHaveText('Select a shift');
    await expect(err('From')).toHaveText('Select the first date of the gap');
    await expect(err('To')).toHaveText('Select the last date of the gap');
    const yesterday = yesterdayIn(BUSINESS_TZ);
    await expect(roster.control(card, 'From')).toHaveAttribute('max', yesterday);
    await expect(roster.control(card, 'To')).toHaveAttribute('max', yesterday);
    await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toBeHidden();
  });

  test('RPR-01 reprocess form: scopes, yesterday defaults and two-stage validation', async ({ page }) => {
    const rp = new ReprocessPage(page);
    await rp.open();
    expect((await rp.field('Reprocess For').locator('option').allInnerTexts()).map(t => t.trim()))
      .toEqual(['One employee', 'A branch', 'A department', 'All employees']);
    const yesterday = yesterdayIn(BUSINESS_TZ);
    for (const l of ['From Date', 'To Date']) {
      await expect(rp.field(l)).toHaveValue(yesterday);
      await expect(rp.field(l)).toHaveAttribute('max', yesterday);
    }
    await rp.previewBtn.click();
    await expect(rp.fieldError('Reason')).toHaveText('Enter why the attendance is being reprocessed.');
    await rp.setReason(`RPR-01 automation (${RUN_TAG})`);
    await rp.previewBtn.click();
    await expect(rp.fieldError('Employee')).toHaveText('Select the employee.');
    expect((await rp.history.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean)).toEqual([
      'Sl.No', 'Queued On', 'Reprocessed For', 'Dates', 'Reason', 'Status', 'Employees',
      'Days Judged', 'Days Changed', 'Locked', 'Now Need Review', 'Overtime To Approve', 'Run By',
    ]);
  });

  test('RPR-02 preview tells how many employee-days would be judged again (never run)', async ({ page }) => {
    const rp = new ReprocessPage(page);
    await rp.open();
    await rp.previewFor({ employee: employee.label, from: reprocessPreview.from, to: reprocessPreview.to, reason: `RPR-02 preview only (${RUN_TAG})` });
    await expect(rp.summary).toContainText(`${reprocessPreview.employees} employee(s)`);
    await expect(rp.summary).toContainText(`${reprocessPreview.employeeDays} employee-day(s)`);
    await expect(rp.runBtn).toBeVisible();
    await rp.cancelBtn.click();
    await expect(rp.summary).toBeHidden();
  });
});

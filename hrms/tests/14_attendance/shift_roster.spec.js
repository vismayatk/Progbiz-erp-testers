'use strict';

/**
 * Attendance › Shift Roster — assign, edit, delete, overlap refusal and validation. Rows are created only at Employee scope for the dedicated
 * attendance employee, in a future week owned by the test, and deleted in teardown.
 */
const { test, expect } = require('../../fixtures/attendanceFixtures');
const { RosterPage } = require('../../pages/attendance/RosterPage');
const { BUSINESS_TZ } = require('../../data/attendanceData');
const { roster: R } = require('../../data/shiftData');
const { todayIn } = require('../../flows/attendanceDates');

const assignment = week => ({ scope: 'Employee', target: R.employee, shift: R.shift, from: week.from, to: week.to });

/** Tomorrow (ISO) in the business timezone, computed from today's calendar date. */
function tomorrowIn(tz) {
  const [y, m, d] = todayIn(tz).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

test.describe('Shift Roster — assignments', () => {
  test.describe.configure({ mode: 'parallel' });

  test('ROS-01 an employee-scope assignment is listed as Upcoming with Edit and Delete', async ({ page, ownedAssignments }) => {
    const a = assignment(R.weeks.create);
    await ownedAssignments.claim(a);
    const roster = new RosterPage(page);
    await roster.open();
    await roster.assign(a);
    expect(await roster.rowData(a)).toMatchObject({ Scope: 'Employee', Target: R.employee, Shift: R.shift, Status: 'Upcoming' });
    await expect(roster.row(a).locator('[data-bs-title="Edit"]')).toHaveCount(1);
    await expect(roster.row(a).locator('[data-bs-title="Delete"]')).toHaveCount(1);
  });

  test('ROS-02 editing the end date persists after a reload', async ({ page, ownedAssignments }) => {
    const w = R.weeks.edit;
    const a = assignment(w);
    await ownedAssignments.claim(a);
    const roster = new RosterPage(page);
    await roster.open();
    await roster.assign(a);
    await roster.editTo(a, w.newTo);
    await page.reload();
    await roster.open();
    await roster.showAll();
    await expect(roster.row({ ...a, to: w.newTo })).toHaveCount(1);
  });

  test('ROS-03 an upcoming assignment is deleted after confirmation', async ({ page, ownedAssignments }) => {
    const a = assignment(R.weeks.remove);
    await ownedAssignments.claim(a);
    const roster = new RosterPage(page);
    await roster.open();
    await roster.assign(a);
    await roster.row(a).locator('[data-bs-title="Delete"]').click();
    await expect(roster.popup).toContainText(`Delete the upcoming assignment of shift '${R.shift}' for employee ${R.employee}`);
    await expect(roster.popup).toContainText('It has not started yet, so no attendance is affected.');
    await roster.popup.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(roster.popup).toContainText(`Upcoming assignment of '${R.shift}' deleted`);
    await expect(roster.row(a)).toHaveCount(0);
  });

  test('ROS-04 an overlapping assignment for the same employee is refused', async ({ page, ownedAssignments }) => {
    const w = R.weeks.overlap;
    const a = assignment(w);
    await ownedAssignments.claim(a);
    const roster = new RosterPage(page);
    await roster.open();
    await roster.assign(a);

    await roster.openAssign();
    await roster.fillAssign({ ...a, from: w.clashFrom, to: w.clashTo });
    await roster.submitAssign();
    const text = await roster.popupText();
    expect(text).toMatch(R.messages.overlap);
    expect(text).toContain(w.clashDay);
    await expect(roster.assignCard, 'the form stays open for correction').toBeVisible();
    await roster.showAll();
    await expect(roster.row({ ...a, from: w.clashFrom }), 'nothing was saved').toHaveCount(0);
  });

});

test.describe('Shift Roster — form validation', () => {
  test.describe.configure({ mode: 'parallel' });

  test('ROS-06 required fields are reported on the field they belong to', async ({ page }) => {
    const roster = new RosterPage(page);
    await roster.open();
    await roster.openAssign();
    await roster.submitAssign();
    await expect(roster.fieldError('Shift')).toHaveText(R.messages.shift);

    await roster.fillAssign({ shift: R.shift, scope: 'Employee' });
    await roster.submitAssign();
    await expect(roster.fieldError('Target')).toHaveText(R.messages.employee);

    await roster.fillAssign({ scope: 'Branch' });
    await roster.submitAssign();
    await expect(roster.fieldError('Target')).toHaveText(R.messages.branch);

    await roster.control(roster.assignCard, 'Target').selectOption({ label: R.branches[0] });
    await roster.control(roster.assignCard, 'Effective From').fill('');
    await roster.control(roster.assignCard, 'Effective From').blur();
    await roster.submitAssign();
    await expect(roster.fieldError('Effective From')).toHaveText(R.messages.from);
    await expect(roster.assignCard, 'nothing was assigned').toBeVisible();
  });

  test('ROS-07 Effective To earlier than Effective From is blocked by the form', async ({ page }) => {
    const roster = new RosterPage(page);
    await roster.open();
    await roster.openAssign();
    const card = roster.assignCard;
    await roster.fillAssign({ shift: R.shift, scope: 'Branch', target: R.branches[1], from: '2027-03-10', to: '2027-03-05' });
    await expect(roster.control(card, 'Effective To')).toHaveAttribute('min', '2027-03-10');
    expect(await roster.control(card, 'Effective To').evaluate(el => el.validity.rangeUnderflow)).toBe(true);
    await roster.submitAssign();
    await expect(card, 'the browser blocks submission').toBeVisible();
    await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toBeHidden();
  });

  test('ROS-08 scope decides the target control; Effective From defaults to tomorrow', async ({ page }) => {
    const roster = new RosterPage(page);
    await roster.open();
    await roster.openAssign();
    const card = roster.assignCard;
    await expect(roster.control(card, 'Scope').locator('option')).toHaveText(['Branch', 'Department', 'Employee']);
    await expect(roster.control(card, 'Effective From')).toHaveValue(tomorrowIn(BUSINESS_TZ));

    await roster.fillAssign({ scope: 'Branch' });
    await expect(roster.control(card, 'Target').locator('option')).toContainText(R.branches);
    await roster.fillAssign({ scope: 'Employee' });
    await expect(roster.group(card, 'Target').getByPlaceholder('Search employee…')).toBeVisible();
    await card.getByRole('button', { name: 'Cancel' }).click();
    await expect(card).toBeHidden();
  });
});

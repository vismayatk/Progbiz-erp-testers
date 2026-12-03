'use strict';

/**
 * Attendance › Regularization (correction requests) — grid, form and field validation.
 * Nothing is submitted: a request needs an attendance day to correct, and the suite does not
 * create attendance (the Test Data Generator is not used).
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { AttendanceRegularizationPage } = require('../../pages/attendance/AttendanceRegularizationPage');

const { messages, headers } = data;

test.describe('Regularization — form', () => {
  test.describe.configure({ mode: 'parallel' });

  test('RGL-01 grid headers and the empty submit validation are field-specific', async ({ page }) => {
    const reg = new AttendanceRegularizationPage(page);
    await reg.open();
    expect((await reg.grid.locator('thead th').allInnerTexts()).map(t => t.trim())).toEqual(headers.regularization);

    await reg.openForm();
    await reg.type.selectOption({ label: 'Missed Check In' });
    await reg.submitBtn.click();
    await expect(reg.fieldError(/Employee/)).toHaveText(messages.regularization.employeeRequired);
    await expect(reg.fieldError(/In Time/)).toHaveText(messages.regularization.inTimeRequired);
    await expect(reg.fieldError(/Reason/)).toHaveText(messages.regularization.reasonRequired);
    await expect(reg.fieldError(/Date/), 'Date is pre-filled, so it has no error').toHaveCount(0);
  });

  test('RGL-02 the Type decides which time fields are shown and required', async ({ page }) => {
    const reg = new AttendanceRegularizationPage(page);
    await reg.open();
    await reg.openForm();
    const cases = [
      { type: 'Missed Check In', inReq: true, outShown: false },
      { type: 'Missed Check Out', inShown: false, outReq: true },
      { type: 'Missed Check In and Check Out', inReq: true, outReq: true },
      { type: 'Wrong Punch', inReq: false, outReq: false },
    ];
    for (const c of cases) {
      await test.step(c.type, async () => {
        await reg.type.selectOption({ label: c.type });
        const inLabel = reg.group(/In Time/).locator('label');
        const outLabel = reg.group(/Out Time/).locator('label');
        if (c.inShown === false) await expect(reg.inTime).toBeHidden();
        else await expect(inLabel).toHaveText(c.inReq ? /In Time\s*\*/ : /^\s*In Time\s*$/);
        if (c.outShown === false) await expect(reg.outTime).toBeHidden();
        else await expect(outLabel).toHaveText(c.outReq ? /Out Time\s*\*/ : /^\s*Out Time\s*$/);
      });
    }
    await reg.cancelBtn.click();
    await expect(reg.submitBtn).toBeHidden();
  });
});

test.describe('Regularization — workflow', () => {
  test.describe.configure({ mode: 'parallel' });

});

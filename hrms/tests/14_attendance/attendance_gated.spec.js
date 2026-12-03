'use strict';

/**
 * Attendance checks that need extra accounts or a test-only org unit. Each one is SKIPPED with
 * the reason when its configuration is missing (see README → Setup → optional accounts):
 *
 *   ROLE-01  HRMS_ATT_LIMITED_USERNAME / _PASSWORD — a login WITHOUT attendance-admin rights.
 *
 * The second user runs in their own browser context through the project's withUser() helper, so
 * their screen and recording are attached on failure.
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { withUser } = require('../../flows/userSession');
const { BasePage } = require('../../pages/BasePage');

const { gated } = data;

test.describe('Attendance — role and org-unit dependent checks', () => {
  test('ROLE-01 a user without attendance-admin rights cannot use the admin attendance pages', async ({ browser }, testInfo) => {
    test.skip(!gated.limitedUser, 'BLOCKED: set HRMS_ATT_LIMITED_USERNAME / HRMS_ATT_LIMITED_PASSWORD (a non-admin login).');
    test.info().annotations.push({ type: 'assumption', description: 'A restricted page renders the app\'s "nothing at this address" state, as role-removed pages do in 03_attendance/interactions.spec.js.' });
    await withUser(browser, testInfo, gated.limitedUser, async page => {
      for (const route of ['shifts', 'shift-roster', 'attendance-finalization', 'attendance-reprocess', 'overtime-approval']) {
        await test.step(`/${route}`, async () => {
          const po = new BasePage(page, route);
          await page.goto(`${po.baseUrl}/${route}`, { waitUntil: 'domcontentloaded' });
          // Positive signal first (the app's removed-page message), then no admin grid behind it.
          await expect(page.getByText(/nothing at this address/i), `/${route} should be refused`).toBeVisible();
          await expect(page.locator('.main-content table')).toHaveCount(0);
        });
      }
    });
  });
});

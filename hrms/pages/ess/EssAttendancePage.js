'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');

/**
 * My Workspace › Attendance (/my-workspace/attendance), › Shift (/my-workspace/my-shift), › Locations (/my-workspace/locations)
 * for the SIGNED-IN user. (MyAttendancePage.js serves the older smoke suite.)
 *
 * Verified on hrms-test, 24 Oct 2026:
 *  - Header buttons "My Locations", "Add Request". Tabs (a.nav-link): Dashboard, Requests,
 *    Calendar, History, Device Data.
 *  - Dashboard: "Today · <dd Mon yyyy>" (Actual In/Out, Worked, Break, Overtime, Shift, Planned,
 *    Late / Early) and "This Month · <Month yyyy>" (Present Days, Absent Days, Late Marks).
 *  - Requests: collapsible "My Correction / Missing-Punch Requests" and "My Late In / Early Out
 *    Requests", each with "N total" badges and "New Request".
 *  - Calendar: month grid (Sun … Sat), legend Present, Absent, Half Day, Leave, Holiday,
 *    Weekly Off, LOP, No Shift Assigned, Not Employed; buttons "Previous month" / "Next month".
 *  - History "Attendance History": Date | Shift | In | Out | Worked | Late | Early | Status;
 *    status filter All/Present/Absent/Half Day/Leave/Holiday/Weekly Off/LOP/No Shift Assigned.
 *  - Device Data: Punch Time | Type | Source | Device | Location | Status | Sync Time | Selfie;
 *    filters Source (All/Biometric Device/Mobile App/Screen Tracker), Type (All/Check In/Check Out),
 *    Status (All/Accepted/Rejected/Pending).
 *  - My Shift: shift details, or "No shift is assigned to you".
 *  - My Locations: list, or "No work locations yet" + "Add your first location".
 *  All tabs' controls stay in the DOM, so visible-only locators are used for filters.
 */
class EssAttendancePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/attendance');
    this.addRequestBtn = page.getByRole('button', { name: 'Add Request' });
    this.myLocationsBtn = page.locator('.main-content').getByRole('link', { name: 'My Locations' })
      .or(page.locator('.main-content').getByRole('button', { name: 'My Locations' }));
    this.todayCard     = page.getByText(/^Today · \d{2} \w{3} \d{4}$/);
    this.monthCard     = page.getByText(/^This Month · \w+ \d{4}$/);
    this.historyTable  = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Worked' }) });
    this.deviceTable   = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Selfie' }) });
    this.prevMonthBtn  = page.getByRole('button', { name: 'Previous month' });
    this.nextMonthBtn  = page.getByRole('button', { name: 'Next month' });
  }

  async open() { await this.openAndWaitFor(this.page.locator('.main-content a.nav-link', { hasText: 'Dashboard' })); }

  tab(name) {
    return this.page.locator('.main-content a.nav-link').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
  }

  async goToTab(name) {
    await this.tab(name).click();
    await expect(this.tab(name)).toHaveClass(/\bactive\b/);
  }

  /** Visible <select> that offers `option` (filters of the current tab). */
  visibleSelectWith(option) {
    return this.page.locator('.main-content select')
      .filter({ has: this.page.locator('option', { hasText: new RegExp(`^\\s*${option}\\s*$`) }) })
      .filter({ visible: true });
  }

  async optionsOf(select) {
    return (await select.locator('option').allInnerTexts()).map(t => t.trim());
  }

  /** "October 2026"-style title of the calendar month currently shown. */
  calendarTitle() {
    return this.page.locator('.main-content .card-title')
      .filter({ hasText: /^\s*(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\s*$/ })
      .filter({ visible: true });
  }
}

module.exports = { EssAttendancePage };

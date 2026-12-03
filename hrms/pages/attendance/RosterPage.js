'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe } = require('./gridHelpers');
const { slashDate } = require('../../flows/attendanceDates');

/**
 * Attendance › Shift Roster (/shift-roster).
 * (The older ShiftRosterPage.js serves the read-only interaction suite and is left unchanged.)
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  - "Add New" opens the "Assign a Shift" card (inside a <form>): Shift*, Scope* (Branch |
 *    Department | Employee — no Company), Target* (a <select> for Branch/Department, a
 *    "Search employee…" type-ahead for Employee), Effective From* (defaults to tomorrow, min today),
 *    Effective To (HTML `min` = Effective From, so an earlier date is blocked by the browser);
 *    buttons Clear / Cancel / Assign. Field errors: `div.validation-message` in the field's
 *    `div.col-md-3` ("Select a shift", "Select the employee for this assignment",
 *    "Select the branch for this assignment", "Select the effective from date").
 *  - Overlap is refused with a popup: "Shift Roster '<shift>' is already assigned here and its
 *    timings overlap on <day>, <date>. Two shifts cannot run at the same time — …".
 *  - Grid: Sl.No | Scope | Target | Shift | From | To | Status (Upcoming | In effect | Ended) |
 *    actions; dates dd/mm/yyyy, open-ended To shows "-". Upcoming rows: Edit + Delete;
 *    In-effect rows: Edit only. Edit opens "Edit Assignment" (Update button).
 *  - Delete asks "Delete upcoming assignment" → "Yes, delete it" and reports
 *    "Upcoming assignment of '<shift>' deleted".
 *  - "Fill Roster Gap" (past dates only) is permanent — the suite never submits it.
 */
class RosterPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'shift-roster');

    this.addNewBtn   = page.getByRole('button', { name: 'Add New' });
    this.fillGapBtn  = page.getByRole('button', { name: 'Fill Roster Gap' });
    this.assignCard  = page.locator('.main-content .card').filter({ has: page.locator('.card-header, .card-title', { hasText: /Assign a Shift/i }) });
    this.editCard    = page.locator('.main-content .card').filter({ has: page.locator('.card-header, .card-title', { hasText: /Edit Assignment/i }) });
    this.grid        = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Scope' }) });
    this.gridRows    = this.grid.locator('tbody tr');
    this.pageSize    = page.locator('#page_size');
    this.popup       = page.locator('.swal2-popup');
    // "Fill a Past Roster Gap" (Employee *, Shift *, From *, To * — dates capped at yesterday).
    this.gapCard     = page.locator('.main-content .card').filter({ has: page.locator('.card-header, .card-title', { hasText: /Fill a Past Roster Gap/i }) });
  }

  async openFillGap() {
    await expect(async () => {
      await this.fillGapBtn.click();
      await expect(this.gapCard).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }

  async open() {
    await this.openAndWaitFor(this.grid);
  }

  async openAssign() {
    // The first click can be swallowed by a pending re-render; retry until the card is open.
    await expect(async () => {
      await this.addNewBtn.click();
      await expect(this.assignCard).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }

  group(card, label) {
    return card.locator('div[class*="col-md"]').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  control(card, label) { return this.group(card, label).locator('input, select').first(); }
  fieldError(label, card = this.assignCard) { return this.group(card, label).locator('.validation-message'); }

  async setDate(card, label, iso) {
    const c = this.control(card, label);
    await c.fill(iso);
    await c.blur();
    await expect(c).toHaveValue(iso);
  }

  /** Choose the target for the current scope (branch/department name, or "Name [CODE]"). */
  async setTarget(card, scope, target) {
    if (scope === 'Employee') {
      const input = this.group(card, 'Target').getByPlaceholder('Search employee…');
      const code = target.match(/\[(.+)\]/)?.[1] || target;
      const option = this.group(card, 'Target').locator('ul.dropdown-menu.show').getByRole('button', { name: target, exact: true });
      await expect(async () => {
        await input.clear();
        await input.pressSequentially(code, { delay: 50 });
        await expect(option).toBeVisible({ timeout: 3_000 });
      }).toPass();
      await option.click();
      await expect(input).toHaveValue(target);
    } else {
      await this.control(card, 'Target').selectOption({ label: target });
    }
  }

  /**
   * Fill the Assign card.
   * @param {{shift?:string, scope?:'Branch'|'Department'|'Employee', target?:string, from?:string, to?:string}} a
   */
  async fillAssign(a, card = this.assignCard) {
    if (a.shift) await this.control(card, 'Shift').selectOption({ label: a.shift });
    if (a.scope) await this.control(card, 'Scope').selectOption({ label: a.scope });
    if (a.target) await this.setTarget(card, a.scope, a.target);
    if (a.from !== undefined) await this.setDate(card, 'Effective From', a.from);
    if (a.to !== undefined) await this.setDate(card, 'Effective To', a.to);
  }

  async submitAssign() {
    await this.assignCard.getByRole('button', { name: 'Assign' }).click();
  }

  /** Assign and expect the row to be listed. */
  async assign(a) {
    await this.openAssign();
    await this.fillAssign(a);
    await this.submitAssign();
    await expect(this.assignCard, 'assign card closes on success').toBeHidden();
    await this.showAll();
    await expect(this.row(a)).toHaveCount(1);
  }

  async showAll() {
    await this.pageSize.selectOption('100');
    await expect(this.gridRows.first()).toBeVisible();
  }

  /** Row by target + shift + From date (+ To when given). */
  row({ target, shift, from, to }) {
    const cell = text => this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(text)}\\s*$`) });
    let rows = this.gridRows.filter({ has: cell(target) }).filter({ has: cell(shift) }).filter({ has: cell(slashDate(from)) });
    if (to) rows = rows.filter({ has: cell(slashDate(to)) });
    return rows;
  }

  async rowData(a) {
    await expect(this.row(a)).toHaveCount(1);
    return rowToObject(this.grid, this.row(a));
  }

  async popupText() {
    await expect(this.popup).toBeVisible();
    const t = (await this.popup.innerText()).replace(/\s+/g, ' ').trim();
    await this.popup.locator('.swal2-confirm').click();
    await expect(this.popup).toBeHidden();
    return t;
  }

  async editTo(a, newTo) {
    await this.row(a).locator('[data-bs-title="Edit"]').click();
    await expect(this.editCard).toBeVisible();
    await this.setDate(this.editCard, 'Effective To', newTo);
    await this.editCard.getByRole('button', { name: 'Update' }).click();
    await expect(this.editCard).toBeHidden();
  }

  /** Delete one of the suite's UPCOMING assignments; a no-op when it is not listed. */
  async deleteUpcoming(a) {
    await this.open();
    await this.showAll();
    const row = this.row(a);
    if (!(await row.count())) return;
    await row.locator('[data-bs-title="Delete"]').click();
    await expect(this.popup).toContainText('Delete upcoming assignment');
    await this.popup.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(this.popup).toContainText(`Upcoming assignment of '${a.shift}' deleted`);
    await expect(row).toHaveCount(0);
  }
}

module.exports = { RosterPage };

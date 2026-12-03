'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe, columnIndex } = require('./gridHelpers');

/**
 * Attendance › Shifts & Rules — list (/shifts) and the shift form (/shift, /shift/<id>).
 * (The older ShiftsPage.js serves the read-only interaction suite and is left unchanged.)
 *
 * Verified on hrms-test, 22 Oct 2026:
 *  LIST  "Shift Definitions": search "Search by shift name" + search button, Filter link →
 *        #filterOffcanvas (Shift Type, Status, Night Shift, Shift Start Time From/To,
 *        Clear Filter / Apply Filter), #page_size, "New Shift" link.
 *        Grid: Sl.No | Shift Name | Type | Timing | Night | Active | Assigned | Action.
 *        Row actions (data-bs-title): "Edit", "Delete", or — for a shift on the roster —
 *        "Used on the roster — cannot be deleted". Delete asks "Delete shift" →
 *        "Yes, delete it" / "Keep it". Newest shift is listed first.
 *  FORM  Tabs (a.nav-link): General, Late/Early, Half/Absent, Overtime, Shift Premium,
 *        Working Days, Punch/Geo, Regularization/Payroll. Each field is a <label> plus its
 *        control(s) inside one `div.col-md-*`; durations are an hours <input> + minutes <select>.
 *        Type: Standard (1) / Flexible (3); Flexible adds Flexible Mode (Windowed / Fully Flexible),
 *        Window Open/Close and Core Start/End. Checkboxes carry stable ids (#act, #ngt, #ote …).
 *        "Save Shift" → success popup "Shift saved" and back to /shifts. Invalid input → SweetAlert2
 *        popup + inline message (field-level `.validation-message`, cross-field `.text-danger.fs-11`).
 *        Editing an assigned shift shows "…create a new version effective from …".
 *        Cancel with unsaved edits → "Unsaved changes" popup: "Discard Changes" / "Continue Editing".
 */
class ShiftRulesPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'shifts');

    // ── list ──────────────────────────────────────────────────────────────
    this.newShiftLink  = page.getByRole('link', { name: 'New Shift' });
    this.search        = page.getByPlaceholder('Search by shift name');
    this.searchBtn     = this.search.locator('xpath=..').getByRole('button');
    this.grid          = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Assigned' }) });
    this.gridRows      = this.grid.locator('tbody tr');
    this.pageSize      = page.locator('#page_size');
    this.filterLink    = page.locator('[data-bs-target="#filterOffcanvas"]');
    this.filterPanel   = page.locator('#filterOffcanvas');
    this.applyFilter   = this.filterPanel.getByRole('button', { name: 'Apply Filter' });
    this.clearFilter   = this.filterPanel.getByRole('button', { name: 'Clear Filter' });

    // ── form ──────────────────────────────────────────────────────────────
    this.saveBtn       = page.getByRole('button', { name: 'Save Shift' });
    this.cancelBtn     = page.locator('.main-content').getByRole('button', { name: 'Cancel', exact: true });
    this.activeChk     = page.locator('#act');
    this.nightChk      = page.locator('#ngt');
    this.otEligibleChk = page.locator('#ote');
    this.summaryErrors = page.locator('.shift-validation-summary .validation-message');
    this.crossFieldErr = page.locator('.main-content .text-danger.fs-11');
    this.lateExplainer = page.locator('.main-content small.text-muted').filter({ hasText: /^\s*A late mark is raised once/ });
    this.versionNote   = page.getByText(/create a new version effective from/);

    this.popup         = page.locator('.swal2-popup');
  }

  // ── list ────────────────────────────────────────────────────────────────

  async open() {
    await this.openAndWaitFor(this.grid);
  }

  async showAll() {
    await this.pageSize.selectOption('100');
    await expect(this.gridRows.first()).toBeVisible();
  }

  /** Row whose Shift Name cell is exactly `name`. */
  row(name) {
    return this.gridRows.filter({
      has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`) }),
    });
  }

  async rowData(name) {
    await expect(this.row(name)).toHaveCount(1);
    return rowToObject(this.grid, this.row(name));
  }

  async searchFor(name) {
    await this.search.fill(name);
    await this.searchBtn.click();
    await expect.poll(async () => {
      const names = await this.columnValues('Shift Name');
      return names.length > 0 && names.every(n => n.toLowerCase().includes(name.toLowerCase()));
    }, { message: `shift list should be narrowed to "${name}"` }).toBe(true);
  }

  /** All values of one column (by header text) in the current grid page. */
  async columnValues(header) {
    const i = await columnIndex(this.grid, header);
    return this.gridRows.evaluateAll((trs, idx) => trs.map(tr => (tr.cells[idx]?.innerText || '').trim()), i);
  }

  /**
   * Apply list filters through the off-canvas.
   * @param {{type?:string, status?:string, night?:string}} f option labels
   */
  async filter({ type, status, night } = {}) {
    await this.filterLink.click();
    await expect(this.applyFilter).toBeVisible();
    if (type) await this._panelSelect('Shift Type').selectOption({ label: type });
    if (status) await this._panelSelect('Status').selectOption({ label: status });
    if (night) await this._panelSelect('Night Shift').selectOption({ label: night });
    await this.applyFilter.click();
    await expect(this.filterPanel).not.toHaveClass(/\bshow\b/);
  }

  async openNew() {
    await this.open();
    await this.newShiftLink.click();
    await expect(this.saveBtn, 'New Shift form should open').toBeVisible();
    await expect(this.page).toHaveURL(/\/shift$/);
  }

  async openEdit(name) {
    await this.open();
    await this.showAll();
    await this.row(name).locator('[data-bs-title="Edit"]').click();
    await expect(this.page).toHaveURL(/\/shift\/[0-9a-f-]{36}$/);
    await expect(this.field('Shift Name')).toHaveValue(name);
  }

  /** Delete one of the suite's shifts (only when it is not on the roster). */
  async deleteShift(name) {
    await this.open();
    await this.showAll();
    if (!(await this.row(name).count())) return;
    await this.row(name).locator('[data-bs-title="Delete"]').click();
    await expect(this.popup).toContainText(`Delete '${name}'`);
    await this.popup.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(this.row(name)).toHaveCount(0);
  }

  // ── form ────────────────────────────────────────────────────────────────

  tab(name) {
    return this.page.locator('.main-content a.nav-link').filter({ hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`) });
  }

  async goToTab(name) {
    await this.tab(name).click();
    await expect(this.tab(name)).toHaveClass(/\bactive\b/);
  }

  /** The `div.col-md-*` group of a field, by its exact label (asterisk ignored). */
  group(label) {
    return this.page.locator('.main-content div[class*="col-md"]').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  /** First control of a field (input/select/textarea). */
  field(label) { return this.group(label).locator('input, select, textarea').first(); }

  /** Inline field-level validation message. */
  fieldError(label) { return this.group(label).locator('.validation-message'); }

  async setValue(locator, value) {
    await locator.fill(String(value));
    await locator.blur();
    await expect(locator).toHaveValue(String(value));
  }

  async setText(label, value) { await this.setValue(this.field(label), value); }

  async setSelect(label, optionLabel) {
    await this.field(label).selectOption({ label: optionLabel });
    await expect(this.field(label).locator('option:checked')).toHaveText(optionLabel);
  }

  /** Hours + minutes duration field ("Break Duration", "Standard Working Hours", …). */
  async setDuration(label, hours, minutes = 0) {
    const g = this.group(label);
    // Minutes first: on optional durations (empty by default) the hours box is filled last so a
    // minutes re-render cannot clear it (observed with the empty-option selects).
    await g.locator('select').selectOption({ label: String(minutes).padStart(2, '0') });
    await this.setValue(g.locator('input[type="number"]'), String(hours));
    await expect(g.locator('select option:checked')).toHaveText(String(minutes).padStart(2, '0'));
  }

  async durationOf(label) {
    const g = this.group(label);
    const h = await g.locator('input[type="number"]').inputValue();
    const m = await g.locator('select option:checked').innerText();
    return `${h}:${m.trim()}`;
  }

  /**
   * Fill the form from a spec object (only the keys present are touched).
   * @param {import('../../data/shiftData').ShiftSpec} s
   */
  async fill(s) {
    await this.goToTab('General');
    if (s.name !== undefined) await this.setText('Shift Name', s.name);
    if (s.type) await this.setSelect('Type', s.type);
    if (s.flexibleMode) await this.setSelect('Flexible Mode', s.flexibleMode);
    if (s.active !== undefined) await this.activeChk.setChecked(s.active);
    if (s.night !== undefined) await this.nightChk.setChecked(s.night);
    for (const [label, v] of Object.entries(s.times || {})) await this.setValue(this.field(label), v);
    for (const [label, [h, m]] of Object.entries(s.durations || {})) await this.setDuration(label, h, m);
    if (s.breakDeduction) await this.setSelect('Break Deduction', s.breakDeduction);

    if (s.lateEarly) {
      await this.goToTab('Late/Early');
      for (const [label, v] of Object.entries(s.lateEarly)) await this.setText(label, v);
    }
    if (s.overtime) {
      await this.goToTab('Overtime');
      await this.otEligibleChk.setChecked(s.overtime.eligible);
      for (const [label, v] of Object.entries(s.overtime.numbers || {})) await this.setText(label, v);
      for (const [label, [h, m]] of Object.entries(s.overtime.durations || {})) await this.setDuration(label, h, m);
      for (const [label, v] of Object.entries(s.overtime.selects || {})) await this.setSelect(label, v);
    }
    if (s.workingDays) {
      await this.goToTab('Working Days');
      const ids = { Sun: '#wd0', Mon: '#wd1', Tue: '#wd2', Wed: '#wd3', Thu: '#wd4', Fri: '#wd5', Sat: '#wd6' };
      for (const [day, id] of Object.entries(ids)) await this.page.locator(id).setChecked(s.workingDays.includes(day));
    }
    await this.goToTab('General');
  }

  /** Save and expect success: "Shift saved" and back on the list. */
  async saveExpectSuccess() {
    await this.saveBtn.click();
    await expect(this.popup).toContainText('Shift saved');
    await expect(this.page).toHaveURL(/\/shifts$/);
    await expect(this.grid).toBeVisible();
  }

  /** Save and expect a refusal; returns the popup text and stays on the form. */
  async saveExpectRefusal() {
    await this.saveBtn.click();
    await expect(this.popup.or(this.summaryErrors.first()).first()).toBeVisible();
    await expect(this.page).toHaveURL(/\/shift(\/[0-9a-f-]{36})?$/);
    if (await this.popup.isVisible()) {
      const text = (await this.popup.innerText()).replace(/\s+/g, ' ').trim();
      await this.popup.locator('.swal2-confirm').click();
      await expect(this.popup).toBeHidden();
      return text;
    }
    return (await this.summaryErrors.allInnerTexts()).join(' ');
  }

  /**
   * Leave the form with Cancel. With unsaved edits the app asks first ("Unsaved changes");
   * `decision` answers that popup. Ends on the list unless "Continue Editing" was chosen.
   */
  async cancel(decision = 'Discard Changes') {
    await this.cancelBtn.click();
    const guard = this.popup.filter({ hasText: 'Unsaved changes' });
    await expect(guard.or(this.grid).first()).toBeVisible();
    if (await guard.isVisible()) await guard.getByRole('button', { name: decision }).click();
    if (decision !== 'Continue Editing') await expect(this.page).toHaveURL(/\/shifts$/);
  }

  // ── private ─────────────────────────────────────────────────────────────

  _panelSelect(label) {
    return this.filterPanel.locator('.mb-3').filter({
      has: this.page.locator('label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*$`) }),
    }).locator('select');
  }
}

module.exports = { ShiftRulesPage };

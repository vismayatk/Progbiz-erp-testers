'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { rowToObject, escapeRe, columnIndex } = require('./gridHelpers');

/**
 * Attendance › Geofences — list (/geofences) and form (/geofence).
 * (The older GeofencesPage.js serves the read-only interaction suite and is left unchanged.)
 *
 * Verified on hrms-test, 24 Oct 2026:
 *  - List "Locations": search "Search location or target...", Filter → #filterOffcanvas
 *    (Scope: Company-wide/Branch/Department/Employee; Approval Status: Pending/Approved/Rejected;
 *    Enabled: Yes/No), #page_size, "Add Location".
 *    Grid: Sl.No | Scope | Applies To | Name | Location ("View on map") | Lat | Long | Radius |
 *    Status | Active | Approval | Action. An admin-created location is "Approved" at once;
 *    employee requests show "Pending" + "Level 1 of 1 · <approver>". Row actions: Edit, Delete
 *    (+ Track approval for pending). Delete asks "Confirm — Delete this location?" Yes / No.
 *  - Form "Location details" (Save / Cancel): Scope* (default Employee), Employee* (type-ahead),
 *    Location Name*, Latitude*, Longitude*, Radius (m)* (default 100), Active (#gfa), map search.
 *    Messages (div.validation-message in the field's col): "Enter the location name",
 *    "Enter the latitude", "Enter the longitude", "Latitude must be between -90 and 90",
 *    "Longitude must be between -180 and 180", "Radius must be between 1 and 100000 metres".
 *    "Select the employee" appears only once the other fields are valid (two-stage validation).
 *    Success: popup "Location saved", back on /geofences; Lat/Long shown with 6 decimals.
 */
class GeofencePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'geofences');
    this.addBtn      = page.getByRole('button', { name: 'Add Location' });
    this.grid        = page.locator('.main-content table').filter({ has: page.locator('th', { hasText: 'Radius' }) });
    this.gridRows    = this.grid.locator('tbody tr');
    this.pageSize    = page.locator('#page_size');
    this.filterLink  = page.locator('[data-bs-target="#filterOffcanvas"]');
    this.filterPanel = page.locator('#filterOffcanvas');
    this.form        = page.locator('.main-content .card').filter({ has: page.locator('.card-header, .card-title', { hasText: /Location details/i }) });
    this.saveBtn     = this.form.getByRole('button', { name: 'Save' });
    this.activeChk   = page.locator('#gfa');
    this.popup       = page.locator('.swal2-popup');
  }

  async open() { await this.openAndWaitFor(this.grid); }

  async openNew() {
    await this.open();
    await expect(async () => {
      await this.addBtn.click();
      await expect(this.saveBtn).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await expect(this.page).toHaveURL(/\/geofence$/);
  }

  group(label) {
    return this.form.locator('div[class*="col"]').filter({
      has: this.page.locator(':scope > label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`) }),
    });
  }

  field(label) { return this.group(label).locator('input, select').first(); }
  fieldError(label) { return this.group(label).locator('.validation-message'); }

  async setValue(label, value) {
    const f = this.field(label);
    await f.fill(String(value));
    await f.blur();
    await expect(f).toHaveValue(String(value));
  }

  async pickEmployee(label) {
    const input = this.group('Employee').getByPlaceholder('Search employee…');
    const code = label.match(/\[(.+)\]/)?.[1] || label;
    const option = this.group('Employee').locator('ul.dropdown-menu.show').getByRole('button', { name: label, exact: true });
    await expect(async () => {
      await input.clear();
      await input.pressSequentially(code, { delay: 50 });
      await expect(option).toBeVisible({ timeout: 3_000 });
    }).toPass();
    await option.click();
    await expect(input).toHaveValue(label);
  }

  /** @param {{employee?:string, name?:string, lat?:string, long?:string, radius?:string|number}} g */
  async fill(g) {
    if (g.employee) await this.pickEmployee(g.employee);
    if (g.name !== undefined) await this.setValue('Location Name', g.name);
    if (g.lat !== undefined) await this.setValue('Latitude', g.lat);
    if (g.long !== undefined) await this.setValue('Longitude', g.long);
    if (g.radius !== undefined) await this.setValue('Radius (m)', g.radius);
  }

  async save() { await this.saveBtn.click(); }

  async saveExpectSuccess() {
    await this.save();
    await expect(this.popup).toContainText('Location saved');
    await expect(this.page).toHaveURL(/\/geofences$/);
  }

  async showAll() {
    await this.pageSize.selectOption('100');
    await expect(this.gridRows.first()).toBeVisible();
  }

  row(name) {
    return this.gridRows.filter({ has: this.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`) }) });
  }

  async rowData(name) {
    await expect(this.row(name)).toHaveCount(1);
    return rowToObject(this.grid, this.row(name));
  }

  async columnValues(header) {
    const i = await columnIndex(this.grid, header);
    return this.gridRows.evaluateAll((trs, idx) => trs.map(tr => (tr.cells[idx]?.innerText || '').trim()), i);
  }

  async filter({ scope, approval, enabled } = {}) {
    await this.filterLink.click();
    const apply = this.filterPanel.getByRole('button', { name: 'Apply Filter' });
    await expect(apply).toBeVisible();
    const sel = l => this.filterPanel.locator('.mb-3').filter({ has: this.page.locator('label', { hasText: new RegExp(`^\\s*${escapeRe(l)}\\s*$`) }) }).locator('select');
    if (scope) await sel('Scope').selectOption({ label: scope });
    if (approval) await sel('Approval Status').selectOption({ label: approval });
    if (enabled) await sel('Enabled').selectOption({ label: enabled });
    await apply.click();
    await expect(this.filterPanel).not.toHaveClass(/\bshow\b/);
  }

  /** Delete one of the suite's locations; no-op when not listed. */
  async deleteLocation(name) {
    await this.open();
    await this.showAll();
    if (!(await this.row(name).count())) return;
    await this.row(name).locator('[data-bs-title="Delete"]').click();
    await expect(this.popup).toContainText('Delete this location?');
    await this.popup.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(this.row(name)).toHaveCount(0);
  }
}

module.exports = { GeofencePage };

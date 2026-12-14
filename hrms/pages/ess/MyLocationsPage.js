'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace/locations — "My Work Locations": the employee registers geo
 * work-locations that, once approved on admin /geofences, become valid mobile
 * punch zones.
 *
 * Redesigned build (re-synced 2026-12): the form is hidden until "Add Location"
 * is clicked, then reveals: Location Name* (placeholder "e.g. Home, Site A,
 * Client Office"), Location Type* (Office / Home), Radius (m)*, Latitude*,
 * Longitude* and a "Pinpoint on map" address search, with "Use my location",
 * "Cancel" and "Submit". Latitude/Longitude are READ-ONLY (map/geolocation-set).
 * The "My Locations" grid sits below a GOOGLE MAPS widget and only paints once
 * the map initialises, so it may not render headless — callers tolerate that.
 * "Use my location" (needs geolocation) and "Submit" are never clicked by tests.
 */
class MyLocationsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/locations');

    this.addLocationBtn = this.button('Add Location');   // reveals the form

    // ── "Add A Work Location" form (revealed after Add Location) ────────────
    this.nameInput          = this.main.locator('input[placeholder^="e.g. Home" i]').first();
    this.locationTypeSelect = this.main.locator('select').filter({ has: page.locator('option', { hasText: /Office|Home/i }) }).first();
    this.radiusInput        = this.main.locator('input[type="number"]').nth(0);   // Radius (m)* — editable
    this.latitudeInput      = this.main.locator('input[type="number"]').nth(1);   // Latitude* — READ-ONLY (map-set)
    this.longitudeInput     = this.main.locator('input[type="number"]').nth(2);   // Longitude* — READ-ONLY (map-set)
    this.addressSearchInput = this.main.locator('input[placeholder^="Search an address" i]').first();

    this.useMyLocationBtn = this.button('Use my location');   // needs geolocation — never clicked
    this.submitBtn        = this.button('Submit');            // final submit — never clicked
  }

  /** Reveal the "Add A Work Location" form and wait for its fields. */
  async openAddLocation() {
    if (await this.addLocationBtn.count()) await this.addLocationBtn.click().catch(() => {});
    await this.nameInput.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await this.page.waitForTimeout(300);
  }

  /** Bring the "My Locations" grid into view; returns false if the map (and grid) never paints. */
  async settleGrid() {
    await this.grid.scrollIntoViewIfNeeded({ timeout: 40000 }).catch(() => {});
    return this.grid.waitFor({ state: 'visible', timeout: 40000 }).then(() => true).catch(() => false);
  }

  /** The value currently held by the (editable) Name field. */
  nameValue() { return this.nameInput.inputValue(); }

  /** Draft a work location WITHOUT submitting — only editable fields (Name, Radius) are typed. */
  async fillLocationDraft({ name, radius } = {}) {
    if (name !== undefined)   await this.nameInput.fill(name);
    if (radius !== undefined) await this.radiusInput.fill(String(radius));
    await this.page.waitForTimeout(200);
  }

  /** True when the Lat/Long fields are read-only (map-driven, as probed live). */
  async latLongAreReadOnly() {
    const lat = await this.latitudeInput.getAttribute('readonly');
    const lng = await this.longitudeInput.getAttribute('readonly');
    return lat !== null && lng !== null;
  }

  /** "My Locations" row count — remember: 1 EMPTY placeholder row ≠ 1 location. */
  rowCount() { return this.gridRows.count(); }
}

module.exports = { MyLocationsPage };

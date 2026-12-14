'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace/requests — "My Requests": the employee's unified request tracker.
 *
 * Redesigned build (re-synced 2026-12): no longer a single "Profile Change
 * Requests" card with an empty state. It is now a consolidated, filterable list
 * across every request type (Helpdesk Ticket, Attendance Correction, Leave, Late
 * In / Early Out, Letter Request, Profile Change, Overtime Claim, Comp-off, Leave
 * Revert, Work Location, Resignation) with a "New Request" launcher, a search
 * box, type-count filter chips, a date range, sort, an "actionable only" toggle
 * and pagination. Read-only to assert; nothing is submitted.
 */
class MyRequestsPage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/requests');

    this.newRequestBtn = this.button('New Request');                           // launcher (never clicked)
    // Page-scoped: the request search placeholder is unique ("Search requests"),
    // so it never collides with the sidebar's "Search menu" box.
    this.searchInput   = page.locator('input[placeholder*="Search requests" i]').first();
    this.allTypesChip  = this.main.locator('button, a').filter({ hasText: /All types/i }).first();
  }

  /** True once the "New Request" launcher has rendered (the list loads lazily). */
  hasNewRequest() { return this.newRequestBtn.waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false); }

  /** True once the request search box has rendered. */
  hasSearch() { return this.searchInput.waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false); }

  /** True once the type-filter chips (e.g. "All types") have rendered. */
  hasTypeFilters() { return this.allTypesChip.waitFor({ state: 'attached', timeout: 15000 }).then(() => true, () => false); }

  /** Count of request rows currently rendered (0 when nothing matches the filters). */
  rowCount() { return this.gridRows.count(); }
}

module.exports = { MyRequestsPage };

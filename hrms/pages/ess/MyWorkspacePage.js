'use strict';

const { BasePage } = require('../BasePage');

/**
 * /my-workspace — "My Workspace": the employee's personal ESS landing page. Read-only
 * snapshot: 4 KPI tiles (Leave Available | Today's Attendance | Pending
 * Requests | Letters to Acknowledge), a "My Profile" card (Employee Code,
 * Branch, Email, Phone, Reports To, Joined), "Quick Actions" deep-links and
 * the "Upcoming Holidays" / "Birthdays This Week" widgets.
 * LAZY: content renders after a "Loading your workspace…" placeholder —
 * BasePage.waitReady() already waits for it to clear.
 * No grid, no forms — every control is a navigation shortcut (safe to click).
 */
class MyWorkspacePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace');

    // ── "Quick Actions" deep-links ────────────────────────────────────────
    // Redesigned build: hero buttons (a.btn) AND plain anchor tiles (e.g. the
    // "Payslips" leave-tile is a bare <a>), so match any content-area link/button
    // by its exact accessible name rather than requiring the .btn class.
    this.applyLeaveBtn   = this.navItem('Apply Leave');     // → /my-workspace/leave
    this.myAttendanceBtn = this.navItem('My Attendance');   // → /my-workspace/attendance
    this.payslipsBtn     = this.navItem('Payslips');        // → /my-workspace/payslips (tile)
  }

  /** A content-area link OR button with an exact accessible name (quick-action tiles are bare <a>). */
  navItem(name) {
    const { escapeRe } = require('../BasePage');
    return this.main.locator('a, button, [role="button"]')
      .filter({ hasText: new RegExp(`^\\s*${escapeRe(name)}\\s*$`, 'i') })
      .first();
  }

  /**
   * True when the named KPI tile label is showing (e.g. "Leave Available").
   * DOC-SOURCED, crawl-UNVERIFIED (ess.json recapture caught only the global
   * nav) — assert softly until a re-crawl confirms the tile labels.
   */
  hasKpiTile(label) { return this.containsText(label); }

  /**
   * True when the "My Profile" card rendered (it carries the Employee Code).
   * DOC-SOURCED, crawl-UNVERIFIED (ess.json recapture caught only the global
   * nav) — assert softly until a re-crawl confirms the card text.
   */
  hasProfileCard() { return this.containsText('Employee Code'); }

  /** Click a Quick Action by its name (pure navigation — no data touched). */
  async openQuickAction(name) {
    await this.navItem(name).click();
    await this.waitReady();
  }
}

module.exports = { MyWorkspacePage };

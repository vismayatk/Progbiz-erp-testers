'use strict';

const { BasePage, escapeRe } = require('../BasePage');

/**
 * /my-workspace/profile — "My Profile": the employee's own master record with a
 * "Request a Change" action whose edits are routed to HR as approval requests
 * (they surface on /my-workspace/requests and are decided on /approvals) — never
 * applied directly.
 *
 * Redesigned build (re-synced 2026-12): the change form is no longer inline — it
 * opens in a "Request a Change" OFFCANVAS. Fields (live): First Name, Last Name,
 * Marital Status, Blood Group, Personal Email, Official Email, Phone, Emergency
 * Contact, Emergency Contact Relation*, PAN, UAN, PF Number, ESI Number, Bank
 * Name, Account Number, IFSC, Bank Branch, Account Holder, Reason. "Submit Change
 * Request" is the final submit — never clicked by tests. The old "View My
 * Requests" link is now "Track My Requests" (navigation only, safe).
 */
class MyProfilePage extends BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    super(page, 'my-workspace/profile');

    // The "Request a Change" launcher and the offcanvas it opens.
    this.requestChangeBtn = this.button('Request a Change');
    this.changeOffcanvas  = page.locator('.offcanvas.show, .modal.show, [role="dialog"]:not([aria-hidden="true"])').first();

    // ── "Request a Change" fields (resolved inside the open offcanvas) ─────────
    this.firstNameInput    = this.fieldByLabelIn('First Name');
    this.lastNameInput     = this.fieldByLabelIn('Last Name');
    this.personalEmailInput = this.fieldByLabelIn('Personal Email');
    this.bloodGroupInput   = this.fieldByLabelIn('Blood Group');
    this.relationInput     = this.fieldByLabelIn('Emergency Contact Relation');
    this.reasonInput       = this.changeOffcanvas.locator('textarea').last();

    this.submitChangeRequestBtn = this.changeOffcanvas.locator('button, a.btn')
                                      .filter({ hasText: /^\s*Submit Change Request\s*$/i }).first();
    this.trackMyRequestsBtn     = this.button('Track My Requests');   // navigation only (safe)
  }

  /** A form control (input/textarea/select) following a label, scoped to the open offcanvas. */
  fieldByLabelIn(label) {
    return this.changeOffcanvas
      .locator('label', { hasText: new RegExp(`^\\s*${escapeRe(label)}\\s*\\*?\\s*$`, 'i') })
      .first()
      .locator('xpath=following::input[1] | following::textarea[1] | following::select[1]')
      .first();
  }

  /** Open the "Request a Change" offcanvas and wait for its form to render. */
  async openChangeForm() {
    const { expect } = require('@playwright/test');
    await this.requestChangeBtn.click();
    await expect(this.changeOffcanvas, 'the "Request a Change" form should open').toBeVisible({ timeout: 15000 });
    await this.firstNameInput.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  }

  /** True when the "edits go to HR for approval" helper text is showing in the form. */
  async hasApprovalHelperText() {
    const body = await this.changeOffcanvas.innerText().catch(() => '');
    return /approv|HR review|helps HR/i.test(body);
  }

  /** True when the read-only profile shows the given field label (e.g. "Employee Code"). */
  hasOverviewField(label) { return this.containsText(label); }

  /** Draft a change WITHOUT submitting — fills only the provided fields. */
  async fillChangeDraft({ firstName, lastName, personalEmail, reason } = {}) {
    if (firstName !== undefined)     await this.firstNameInput.fill(firstName);
    if (lastName !== undefined)      await this.lastNameInput.fill(lastName);
    if (personalEmail !== undefined) await this.personalEmailInput.fill(personalEmail);
    if (reason !== undefined)        await this.reasonInput.fill(reason);
    await this.page.waitForTimeout(200);
  }

  /** Follow "Track My Requests" to /my-workspace/requests (read-only navigation). */
  async openMyRequests() {
    await this.trackMyRequestsBtn.click();
    await this.waitReady();
  }
}

module.exports = { MyProfilePage };

'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { FormKit, waitVisible } = require('../FormKit');
const { expectToast, confirmSwal, visibleErrorText } = require('./reUi');

/**
 * /resignation/{guid} — the exit detail page (SRS §11, §7.4, FR-06..08, FR-32..35).
 * Info card + timeline (approver names) + approval card (Approve / Reject / Send Back, optional
 * revised LWD) + HR Review (Confirmed LWD, Notice Treatment, Block gratuity + reason, Exit Checklist
 * Template, HR Remarks, Save) + Retention + Rehire + Letters (preview / generate) + quick links to
 * the checklist, interview and F&F + Close Exit (all-gates readiness).
 *
 * Built text-anchored and resilient: card markup varies, so actions are found by their button text
 * within the content area, and outcomes are asserted on the re-read status / toast.
 */
class ResignationDetailPage extends BasePage {
  constructor(page) {
    super(page, 'resignation');
    this.fk = new FormKit(page);
  }

  async open(guid) {
    // The detail page sometimes comes up as an empty shell on a cold render; reload until its content
    // composes, up to 3 tries.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await this.goto(`resignation/${guid}`);
      if (await this.main.isVisible().catch(() => false)) {
        const ready = await this.main.getByText(/Timeline|Pending Approval|On Notice|HR Review|Approval —|Retention/i).first()
          .waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
        if (ready) { await this.page.waitForTimeout(1200); return; }
      }
      await this.page.waitForTimeout(1500);
    }
    await expect(this.main, 'the exit detail page should render').toBeVisible({ timeout: 15000 });
    await this.page.waitForTimeout(1200);
  }

  /** The whole page text, normalised (for status / gate / timeline assertions). */
  async text() { return (await this.main.innerText().catch(() => '')).replace(/\s+/g, ' ').trim(); }

  /** A coarse status read from the page (On Notice / Pending / Approved / Closed / …). */
  async status() {
    const t = await this.text();
    const m = t.match(/\b(Pending Approval|Sent Back|Approved · On Notice|On Notice|Approved|Closed|Withdrawn|Retained|Rejected|Submitted)\b/i);
    return m ? m[1] : '(unknown)';
  }

  btn(re) { return this.main.locator('button, a.btn, [role="button"]').filter({ hasText: re }).filter({ hasNotText: /back to|cancel|close filter/i }).first(); }

  // ── Approval ─────────────────────────────────────────────────────────────────
  /** Is an Approve control present and enabled for the current admin (amit)? Waits for render. */
  async canApprove() {
    const b = this.btn(/^\s*Approve\s*$/i);
    if (!(await waitVisible(b, 8000))) return false;
    return !(await b.isDisabled().catch(() => true));
  }

  /**
   * Is an Approve control addressed to the current admin AT ALL — present even if still DISABLED
   * (the final approval is gated on a recorded "Proceed with Exit" retention outcome, so Approve
   * renders disabled until retention is recorded). Distinguishes "amit is the approver, pending a
   * pre-step" from "this exit never routed an approval to amit".
   */
  async hasApproveControl() {
    return waitVisible(this.btn(/^\s*Approve\s*$/i), 8000);
  }

  /** The open confirm dialog (Bootstrap modal OR SweetAlert). */
  confirmDialog() { return this.page.locator('.modal.show:visible, .swal2-popup:visible, [role="dialog"]:visible').first(); }

  /**
   * Approve the current level (FR-07). Clicking Approve opens a confirm dialog ("Approve exit
   * request — Are you sure?") with an Approve/Confirm button that must be clicked to commit; an
   * optional revised-LWD field may ride the dialog.
   */
  async approve({ revisedLwd } = {}) {
    const b = this.btn(/^\s*Approve\s*$/i);
    await expect(b, 'an Approve button').toBeVisible({ timeout: 15000 });
    await b.click();
    const dlg = this.confirmDialog();
    await expect(dlg, 'the approve-confirm dialog').toBeVisible({ timeout: 10000 });
    if (revisedLwd) { const d = dlg.locator('input[type="date"]').first(); if (await d.count()) await d.fill(revisedLwd).catch(() => {}); }
    await dlg.locator('button, .swal2-confirm').filter({ hasText: /^\s*Approve\s*$|confirm|yes|proceed|ok/i })
      .filter({ hasNotText: /cancel/i }).first().click();
    await expectToast(this.page, /approv|success|on notice|activated/i, 'Approve exit').catch(() => {});
    await this.page.waitForTimeout(2000);
  }

  async reject({ reason = 'Rejected by automation test' } = {}) {
    const b = this.btn(/^\s*Reject\s*$/i);
    await expect(b, 'a Reject button').toBeVisible({ timeout: 15000 });
    await b.click();
    const dlg = this.confirmDialog();
    await expect(dlg, 'the reject-confirm dialog').toBeVisible({ timeout: 10000 });
    const box = dlg.locator('textarea').first();
    if (await waitVisible(box, 3000)) await box.fill(reason).catch(() => {});
    await dlg.locator('button, .swal2-confirm').filter({ hasText: /^\s*Reject\s*$|confirm|yes|proceed/i })
      .filter({ hasNotText: /cancel/i }).first().click();
    await expectToast(this.page, /reject|success/i, 'Reject exit').catch(() => {});
    await this.page.waitForTimeout(1500);
  }

  /**
   * Pick the Exit Checklist Template in HR Review (matched loosely by `nameLike`) and save — this
   * must happen BEFORE the final approval so the checklist materializes from it at approval
   * (auto-selection yields nothing when several active templates are ambiguous). Returns true if a
   * template was picked.
   */
  // The Exit Checklist Template <select> is the one offering "-- Auto (by designation) --".
  checklistTemplateSelect() { return this.main.locator('select').filter({ has: this.page.locator('option', { hasText: /Auto \(by designation\)/i }) }).first(); }
  saveReviewBtn() { return this.main.locator('button, a.btn').filter({ hasText: /^\s*Save Review\s*$/i }).first(); }

  /** Select the Exit Checklist Template option (no save). Returns the matched label or false. */
  async _pickChecklistTemplate(nameLike) {
    const ct = this.checklistTemplateSelect();
    if (!(await ct.count())) return false;
    const opts = (await ct.locator('option').allTextContents()).map(t => t.trim());
    const match = opts.find(o => o.toLowerCase().includes(nameLike.toLowerCase()) && !/^--|auto/i.test(o))
      || opts.find(o => /Standard Exit/i.test(o))
      || opts.find(o => o && !/^--|auto/i.test(o));   // any real template
    if (!match) return false;
    await ct.selectOption({ label: match });
    await this.page.waitForTimeout(400);
    return match;
  }

  /** Pick the checklist template and save it (standalone, inline pre-approval Save Review). */
  async setChecklistTemplate(nameLike) {
    const match = await this._pickChecklistTemplate(nameLike);
    if (!match) return false;
    const save = this.saveReviewBtn();
    await expect(save, 'the Save Review button').toBeVisible({ timeout: 10000 });
    await save.click();
    await expectToast(this.page, /success|saved|updated|review/i, 'Save checklist template pick').catch(() => {});
    await this.page.waitForTimeout(1500);
    return match;
  }

  // ── HR Review (§7.4) ──────────────────────────────────────────────────────────
  /**
   * Record HR review. Post-approval the HR Review card is READ-ONLY until "Edit HR Review" is
   * clicked; the editable form saves with "Save Amendment" (pre-approval it is inline with "Save
   * Review"). Sets Confirmed LWD, notice treatment and HR remarks; the checklist template is picked
   * separately before approval.
   */
  async saveHrReview({ confirmedLwd, noticeTreatment, hrRemarks, checklistTemplate } = {}) {
    const edit = this.main.locator('button, a.btn').filter({ hasText: /Edit HR Review/i }).first();
    const editing = await edit.count();
    if (editing) { await edit.click(); await this.page.waitForTimeout(1500); }
    const save = this.main.locator('button, a.btn').filter({ hasText: /Save Amendment|Save Review/i }).first();
    if (!(await save.count())) return;   // HR Review not editable in this state
    const scope = save.locator('xpath=ancestor::*[.//input[@type="date"] or .//select or .//textarea][1]');
    const root = (await scope.count()) ? scope : this.main;
    if (confirmedLwd) {
      // Target the Confirmed LWD field by its LABEL (the first date input after a "Confirmed …"
      // label), not merely the first date on the card — otherwise another date (e.g. retention or a
      // notice field) gets the value and the real Confirmed LWD stays blank, keeping the exit gated
      // on "last working day not reached". Fall back to the first enabled non-retention date input.
      let lwd = this.main.locator('xpath=//label[contains(translate(., "CONFIRMED", "confirmed"), "confirmed")]/following::input[@type="date"][1]').first();
      if (!(await lwd.count())) lwd = root.locator('input[type="date"]:not([disabled]):not(#retention-date)').first();
      // Only write if the field is actually present AND editable — post-approval the Confirmed LWD can
      // be read-only until "Edit HR Review" exposes it, and filling a read-only input otherwise hangs
      // the whole step for 30 s. Use a bounded fill (JS-set as a fallback) so a stuck field fails fast
      // rather than stalling; the value is applied via input/change so Blazor's binding persists it.
      if (await lwd.count() && await lwd.isEditable().catch(() => false)) {
        await lwd.fill(confirmedLwd, { timeout: 8000 }).catch(async () => {
          await lwd.evaluate((e, v) => { e.value = v; }, confirmedLwd).catch(() => {});
        });
        await lwd.evaluate(e => { e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur && e.blur(); }).catch(() => {});
        await this.page.waitForTimeout(400);
      }
    }
    if (noticeTreatment) {
      const nt = root.locator('select').filter({ has: this.page.locator('option', { hasText: /Served Fully/i }) }).first();
      if (await nt.count()) await this.fk.setSelect(nt, noticeTreatment, 'Notice Treatment', { loose: true }).catch(() => {});
    }
    if (checklistTemplate) await this._pickChecklistTemplate(checklistTemplate).catch(() => {});   // select; saved by the one Save below
    if (hrRemarks) { const rem = root.locator('textarea').last(); if (await rem.count()) await rem.fill(hrRemarks).catch(() => {}); }
    // Amending a recorded HR review requires a mandatory "Correction Reason" or Save Amendment stays disabled.
    if (editing) {
      const corr = root.locator('textarea[placeholder*="Why the recorded" i], textarea[placeholder*="Correction Reason" i], input[placeholder*="Correction Reason" i]').first();
      if (await corr.count()) await corr.fill('Automated correction — Confirmed LWD set to the effective last working day for closure.').catch(() => {});
    }
    await expect(save, 'Save Amendment/Review should be enabled').toBeEnabled({ timeout: 10000 });
    await save.click();
    await expectToast(this.page, /success|saved|updated|amend|review/i, 'Save HR review').catch(() => {});
    await this.page.waitForTimeout(1200);
  }

  // ── Retention / Rehire (FR-34, FR-35) ──────────────────────────────────────────
  /** The Retention Discussion card (scoped by its Date field) — avoids leaking onto other cards. */
  retentionCard() { return this.page.locator('.card:has(#retention-date), form:has(#retention-date)').first(); }

  /**
   * Tick at least one Participant in the Retention Discussion. Participants* is a REQUIRED custom
   * multi-select: a readonly #retention-participants input that opens a scrollable list of people,
   * each a form-switch (input id `retention-participants-switch-<id>`). Save Retention stays DISABLED
   * until Date + Outcome + ≥1 Participant are set, so this must succeed. Returns true if one ticked.
   */
  async _pickRetentionParticipant() {
    const input = this.page.locator('#retention-participants');
    if (!(await input.count())) return false;
    await input.click({ force: true });                      // open the switch-list panel
    await this.page.waitForTimeout(900);
    const cb = this.page.locator('input[id^="retention-participants-switch-"]').first();
    if (!(await cb.count())) return false;
    await cb.check({ force: true }).catch(async () => { await cb.click({ force: true }).catch(() => {}); });
    await this.page.waitForTimeout(400);
    // close the panel so its overlay doesn't sit over Save Retention
    await this.retentionCard().locator('.card-title, label').filter({ hasText: /Retention Discussion|Outcome/i }).first().click().catch(() => {});
    await this.page.waitForTimeout(400);
    return true;
  }

  /**
   * Record the Retention Discussion (card: #retention-date [locked to the submission date..today],
   * Outcome select [Retain / Proceed with Exit / Hold decision], Participants* multi-select, Summary,
   * "Save Retention"). The FINAL approval of a resignation is gated on a "Proceed with Exit" outcome,
   * so this must run — and SUCCEED — before the last approve. Outcome "Retain" would instead CLOSE
   * the exit as Retained.
   */
  async recordRetention({ outcome = 'Proceed with Exit', date, summary = 'Proceeding with the exit (automation test).' } = {}) {
    if (date) { const d = this.page.locator('#retention-date'); if (await d.count()) { await d.fill(date).catch(() => {}); await d.evaluate(e => e.blur()).catch(() => {}); await this.page.waitForTimeout(300); } }
    const sel = this.main.locator('select').filter({ has: this.page.locator('option', { hasText: /Proceed with Exit/i }) }).first();
    await expect(sel, 'the Retention Outcome select').toBeVisible({ timeout: 10000 });
    await this.fk.setSelect(sel, outcome, 'Retention Outcome', { loose: true });
    // Participants* (required multi-select) — the piece that actually unlocks Save Retention.
    await this._pickRetentionParticipant().catch(() => {});
    const rem = this.retentionCard().locator('textarea').first();
    if (await rem.count()) await rem.fill(summary).catch(() => {});
    const save = this.btn(/Save Retention/i);
    await expect(save, 'Save Retention should enable once Date + Outcome + a Participant are set').toBeEnabled({ timeout: 10000 });
    await save.click();
    await expectToast(this.page, /success|saved|retention|recorded/i, 'Save retention').catch(() => {});
    await this.page.waitForTimeout(1500);
  }

  async recordRehire({ eligibility = 'Eligible', remarks = 'Good leaver — rehire eligible' } = {}) {
    const sel = this.main.locator('select').filter({ has: this.page.locator('option', { hasText: /Eligible/i }) }).first();
    if (await sel.count()) await this.fk.setSelect(sel, eligibility, 'Rehire Eligibility', { loose: true }).catch(() => {});
    const rem = this.main.getByText(/rehire/i).first().locator('xpath=following::textarea[1]').first();
    if (await rem.count()) await rem.fill(remarks).catch(() => {});
    const save = this.btn(/save rehire|record rehire|rehire/i);
    if (await save.count()) { await save.click(); await expectToast(this.page, /success|saved|rehire/i, 'Record rehire').catch(() => {}); }
  }

  // ── Letters (FR-29..31) ─────────────────────────────────────────────────────────
  // The Exit Letters card: one template <select> (-- Choose a letter template -- / Experience /
  // Experience / Relieving). The app issues letters via CHECKBOXES ("Tick one or more letters …")
  // + a "Preview" button (renders the email + PDFs) → Issue. Preview is DISABLED until at least one
  // letter is ticked AND Full & Final settlement is completed. (Replaces the old <select> picker.)
  letterChecks() { return this.main.locator('label[for^="exitletter"], .form-check:has(input[id^="exitletter"]) label'); }
  previewBtn() { return this.main.locator('button, a.btn').filter({ hasText: /^\s*Preview\s*$/i }).first(); }

  /** Which letters the exit offers (checkbox labels, e.g. ["Experience","Relieving"]). */
  async issuableLetters() {
    const labs = this.letterChecks();
    const n = await labs.count();
    const out = [];
    for (let i = 0; i < n; i++) { const t = (await labs.nth(i).innerText().catch(() => '')).trim(); if (t) out.push(t); }
    return [...new Set(out)];
  }

  /** True when the exit type has NO configured letter templates ("No letter templates found…"). */
  async lettersHaveNoTemplates() {
    return /no letter templates found for this exit type/i.test(await this.text());
  }

  /**
   * Issue a letter by name: tick its checkbox → Preview → (fill email body if required) → Issue.
   * Returns 'issued' | 'no-templates' (exit type has no letter templates configured)
   * | 'gated' (Preview disabled — F&F not complete / nothing ticked)
   * | 'not-available' (letter not offered) | 'no-issue-control' | 'not-issued'
   * | 'error:<code>' (letter-engine server error).
   */
  async generateLetter(name) {
    if (await this.lettersHaveNoTemplates()) return 'no-templates';
    const lab = this.letterChecks().filter({ hasText: new RegExp(name, 'i') }).first();
    if (!(await lab.count())) return 'not-available';
    await lab.click().catch(() => {});                 // clicking the label toggles its checkbox
    await this.page.waitForTimeout(700);
    const preview = this.previewBtn();
    if (!(await preview.count())) return 'not-available';
    if (await preview.isDisabled().catch(() => true)) return 'gated';
    await preview.click();
    await this.page.waitForTimeout(2200);
    // Preview may reveal that the exit type has no templates to render.
    if (await this.lettersHaveNoTemplates()) return 'no-templates';
    // The preview is a modal / offcanvas / inline panel; find the Issue/Send control within it.
    const scope = this.page.locator('.modal.show:visible, .offcanvas.show:visible, .swal2-popup:visible').first();
    const root = (await scope.count()) ? scope : this.main;
    // fill a required email body if one is present and empty
    const body = root.locator('textarea, [contenteditable="true"]').first();
    if (await body.count()) {
      const cur = await body.evaluate(e => (e.value !== undefined ? e.value : e.innerText) || '').catch(() => '');
      if (!cur.trim()) await body.fill('Please find the attached exit letter(s). Regards, HR.').catch(() => {});
    }
    const issue = root.locator('button, a.btn').filter({ hasText: /Issue Letter|^\s*Issue\s*$|Send|Generate|Confirm/i })
      .filter({ hasNotText: /cancel|close|back|^\s*Preview\s*$/i }).first();
    if (!(await issue.count())) return 'no-issue-control';
    await issue.click();
    // Poll for the outcome. Success REQUIRES a positive "issued" marker for this letter — the mere
    // disappearance of "No <name> letter has been issued" is NOT success (the section also changes to
    // "No letter templates found…" when nothing can be issued).
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const dtxt = (await this.page.locator('.swal2-popup:visible, .modal.show:visible').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ');
      if (/oops|went wrong|error code|support center/i.test(dtxt)) {
        const code = (dtxt.match(/Error Code:?\s*([A-Z0-9]+)/i) || [])[1] || '';
        await this.page.locator('.swal2-confirm:visible, .swal2-close:visible, .modal.show .btn-close').first().click().catch(() => {});
        return `error:${code || 'unknown'}`;
      }
      if (/are you sure|confirm|proceed|issue these|send (the )?letter/i.test(dtxt)) await confirmSwal(this.page, /issue|send|generate|yes|confirm|proceed/i).catch(() => {});
      const main = (await this.main.innerText().catch(() => '')).replace(/\s+/g, ' ');
      if (/no letter templates found for this exit type/i.test(main)) return 'no-templates';
      // positive issued marker: "<name> letter issued", "issued on <date>", a download/view control
      if (new RegExp(`${name} letter (issued|generated)|${name}[^.]*issued on|issued on [\\d]`, 'i').test(main)
          || (await this.main.locator('a, button').filter({ hasText: new RegExp(`${name}.*(download|view|re-?issue)`, 'i') }).count())) {
        return 'issued';
      }
      await this.page.waitForTimeout(600);
    }
    return 'not-issued';
  }

  // ── Quick links ──────────────────────────────────────────────────────────────
  linkTo(kind, guid) { return `${this.baseUrl}/${kind}/${guid}`; }

  // ── Close Exit (FR-32) ─────────────────────────────────────────────────────────
  closeBtn() { return this.main.locator('button, a.btn').filter({ hasText: /Close Exit/i }).first(); }

  /** Read the "Not ready to close" gate text near the Close button. */
  async readinessText() {
    const t = await this.text();
    const m = t.match(/Not ready to close:?(.{0,400})/i);
    return (m ? m[1] : t).replace(/\s+/g, ' ').trim().slice(0, 400);
  }

  /**
   * Close the exit. Returns { closed:boolean, blockers:string }. The "Close Exit → Ex-Employee"
   * button is DISABLED while any gate is open (the readiness panel lists them), so we read the gates
   * instead of clicking a disabled control; when enabled we click and confirm.
   */
  async closeExit() {
    const b = this.closeBtn();
    await expect(b, 'a Close Exit button').toBeVisible({ timeout: 15000 });
    await this.page.waitForTimeout(600);   // let the reactive disabled-state settle before reading it
    // Read the live DOM disabled state (attribute / class / aria) — more reliable than isDisabled(),
    // which can race the reactive binding and wrongly report enabled, then hang 30 s on a click.
    const stillDisabled = () => b.evaluate(el => el.disabled || el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true').catch(() => true);
    if (await stillDisabled()) {
      return { closed: false, blockers: await this.readinessText() };
    }
    await b.click({ timeout: 10000 }).catch(() => {});
    await this.page.waitForTimeout(800);
    if (await this.page.locator('.swal2-popup').isVisible().catch(() => false)) {
      const said = (await this.page.locator('.swal2-popup').allInnerTexts().catch(() => [])).join(' ').replace(/\s+/g, ' ');
      if (/pending|not settled|required|blocked|cannot|incomplete|must/i.test(said) && !/are you sure|confirm|proceed/i.test(said)) {
        await this.page.locator('.swal2-confirm, .swal2-close').first().click().catch(() => {});
        return { closed: false, blockers: said.slice(0, 400) };
      }
      await confirmSwal(this.page, /close|ex-employee|yes|confirm|proceed/i).catch(() => {});
    }
    await this.page.waitForTimeout(2000);
    await this.open(this.page.url().match(/resignation\/([0-9a-f-]{8,})/i)?.[1] || '');
    const after = await this.status();
    const toast = (await this.page.locator('.swal2-popup, .toast, [role="alert"]').allInnerTexts().catch(() => [])).join(' ');
    if (/closed/i.test(after) || /closed|success|ex-employee/i.test(toast)) return { closed: true, blockers: '' };
    return { closed: false, blockers: (toast || await this.readinessText()).slice(0, 400) };
  }
}

module.exports = { ResignationDetailPage };

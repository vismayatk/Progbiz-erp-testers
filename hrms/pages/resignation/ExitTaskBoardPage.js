'use strict';

const { expect } = require('@playwright/test');
const { BasePage } = require('../BasePage');
const { FormKit } = require('../FormKit');
const { expectToast, confirmSwal } = require('./reUi');

// Confirm a Complete/Waive/N-A action dialog, which on this build is a Bootstrap MODAL (not a
// SweetAlert) — click its confirm button (and fill a reason textarea for Waive).
async function confirmAction(page, re = /^\s*(complete|waive|yes|confirm|proceed|ok|not applicable)\b/i, { reason } = {}) {
  const dlg = page.locator('.modal.show:visible, .swal2-popup:visible, [role="dialog"]:visible').first();
  // The confirm is a SweetAlert2 popup that can take a moment to render on a slow tenant — WAIT for it
  // (up to ~10 s) rather than deciding after a fixed delay, or we skip the confirm, the native
  // window.prompt never fires, and the item silently never settles.
  await dlg.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  if (!(await dlg.isVisible().catch(() => false))) return false;
  if (reason) { const box = dlg.locator('textarea').first(); if (await box.isVisible().catch(() => false)) await box.fill(reason).catch(() => {}); }
  const btn = dlg.locator('button, .swal2-confirm').filter({ hasText: re }).filter({ hasNotText: /cancel|close|back/i }).first();
  await (await btn.count() ? btn : dlg.locator('.swal2-confirm, .btn-primary, .btn-success, .btn-danger').first()).click().catch(() => {});
  await page.waitForTimeout(600);
  return true;
}

/**
 * /exit-actions/{guid} — the per-exit checklist task board (SRS §7.5, FR-20..22).
 * Grid of materialized items (Task | Kind | Owner | Due | Required | Status | Action). HR can
 * Complete / Waive / N-A each item, add ad-hoc items, edit/delete UNSETTLED items. A settled item
 * (Completed / Waived / Not Applicable) is immutable (no edit, no delete) — server-enforced.
 */
class ExitTaskBoardPage extends BasePage {
  constructor(page) {
    super(page, 'exit-actions');
    this.fk = new FormKit(page);
    this._dialogReason = 'Completed by HR (automation test)';
    this._dialogsArmed = false;
  }

  /**
   * HR Complete-on-behalf / Waive fire a NATIVE browser window.prompt ("Reason for completing this
   * task on the owner's behalf") AFTER the Bootstrap confirm modal — the task only settles once a
   * reason is entered and OK is pressed. Playwright AUTO-DISMISSES native dialogs unless a handler is
   * registered, and a dismissed prompt returns null, so the app CANCELS the settlement and the item
   * silently stays Pending. (This bit us once as a false "no-op defect".) Register a handler ONCE that
   * accepts every prompt with a reason and accepts plain confirms, so settle actions go through.
   */
  _armDialogs() {
    if (this._dialogsArmed) return;
    this._dialogsArmed = true;
    this.page.on('dialog', async (d) => {
      try { await d.accept(d.type() === 'prompt' ? this._dialogReason : undefined); }
      catch { /* dialog already handled/closed */ }
    });
  }

  async open(guid) {
    this._armDialogs();
    // Cold renders on a degraded tenant sometimes come up as an empty shell — retry the navigation
    // a few times until the content region is actually visible, rather than failing on one load.
    for (let attempt = 1; attempt <= 3; attempt++) {
      await this.goto(`exit-actions/${guid}`);
      if (await this.main.isVisible().catch(() => false)) break;
      await this.page.waitForTimeout(2000);
    }
    await expect(this.main, 'the exit task board should render').toBeVisible({ timeout: 30000 });
    // The board hydrates its rows asynchronously AFTER the shell renders. Wait for the data to
    // compose — either a task row or the "N / M settled" summary — so an immediate settleAll() does
    // not read an empty grid and give up. (Tenant can be slow; be patient.)
    await Promise.race([
      this.gridRows.first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {}),
      this.main.getByText(/\d\s*\/\s*\d\s*settled|No tasks|no checklist|Mandatory open/i).first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {}),
    ]);
    await this.page.waitForTimeout(1200);
  }

  rows() { return this.gridRows.filter({ hasText: /\S/ }); }
  rowByTitle(title) { return this.gridRows.filter({ hasText: title }).first(); }
  async count() { return this.rows().count(); }

  /** Act on a row (Complete / Waive / N/A / Edit / Delete) by its visible control text/icon. */
  async _act(title, re, { reason } = {}) {
    const row = this.rowByTitle(title);
    await expect(row, `the checklist item "${title}"`).toBeVisible({ timeout: 15000 });
    const ctl = row.locator('button, a.btn, [role="button"], [title]').filter({ hasText: re })
      .or(row.locator(`[title~="${''}"]`));
    const target = (await ctl.count()) ? ctl.first() : row.locator('button, a.btn').filter({ hasText: re }).first();
    await target.click();
    await this.page.waitForTimeout(600);
    await confirmAction(this.page, re, { reason });
    await expectToast(this.page, /success|complet|waiv|updated|not applicable|saved/i, `Item action on "${title}"`).catch(() => {});
    await this.page.waitForTimeout(800);
  }

  completeItem(title) { return this._act(title, /^\s*complete\s*$|complete/i); }
  waiveItem(title, reason = 'Waived by automation test') { return this._act(title, /waive/i, { reason }); }
  naItem(title) { return this._act(title, /n\/?a|not applicable/i); }

  /** Add an ad-hoc checklist item (HR). Due must fall inside approval…LWD. */
  async addAdhoc({ title, kind = 'Other', owner = 'Employee', due } = {}) {
    const add = this.main.locator('button, a.btn').filter({ hasText: /add (task|item|ad-?hoc)|\+ ?task|new task/i }).first();
    await expect(add, 'an Add task control').toBeVisible({ timeout: 15000 });
    await add.click();
    await this.page.waitForTimeout(700);
    const scope = this.page.locator('.modal.show, .offcanvas.show, [role="dialog"]').first();
    const root = (await scope.count()) ? scope : this.main;
    await this.fk.setInput(root.locator('input[type="text"], input:not([type])').first(), title, 'Task Title');
    const kindSel = root.locator('select').filter({ has: this.page.locator('option', { hasText: /Asset Return|Knowledge|Department/i }) }).first();
    if (await kindSel.count()) await this.fk.setSelect(kindSel, kind, 'Kind', { loose: true }).catch(() => {});
    const ownerSel = root.locator('select').filter({ has: this.page.locator('option', { hasText: /Employee|Reporting Manager|Department/i }) }).first();
    if (await ownerSel.count()) await this.fk.setSelect(ownerSel, owner, 'Owner', { loose: true }).catch(() => {});
    if (due) { const d = root.locator('input[type="date"]').first(); if (await d.count()) await d.fill(due).catch(() => {}); }
    const save = this.fk.saveButton(root, /save|add|create/i);
    await save.click();
    await expectToast(this.page, /success|added|saved|created/i, 'Add ad-hoc task').catch(() => {});
    await this.page.waitForTimeout(800);
    await expect(this.rowByTitle(title), `the ad-hoc item "${title}" should be listed`).toBeVisible({ timeout: 15000 });
  }

  /**
   * Complete (or waive, if no Complete) EVERY still-open item — F&F "Mark completed" is gated on all
   * clearance being settled, not just the mandatory ones. Returns how many ACTUALLY settled.
   *
   * Each settle is a THREE-step flow: row action -> SweetAlert2 confirm -> native window.prompt for a
   * reason (handled by _armDialogs, armed in open()). Each action is VERIFIED: after Complete/Waive we
   * re-read the row (polling a few seconds for the async settle) and only count it if it flipped to
   * Completed/Waived/Not-Applicable. An item that genuinely will not settle is recorded as "stuck" and
   * not retried — otherwise the old logic re-clicked the same row every pass and over-reported clicks
   * as settlements. (NB: a dropped native prompt — no dialog handler — previously looked exactly like a
   * server-side no-op; _armDialogs is what makes these settle, so verify there before blaming the app.)
   */
  async settleAll() {
    let settled = 0;
    const stuck = new Set();
    // The grid can still be hydrating when we arrive — wait (up to ~30 s) for at least one row
    // before deciding there is nothing to settle, so a slow board is not mistaken for an empty one.
    for (let w = 0; w < 15; w++) {
      if (await this.rows().count().catch(() => 0)) break;
      await this.page.waitForTimeout(2000);
    }
    // Count rows that are NOT yet settled. VERIFY by watching this count DROP — robust to the fact that
    // a settled row RE-RENDERS with a "Completed on behalf of …" note prepended, which breaks any
    // match-by-old-row-text check (that false-negative made settleAll return 0 even though the item
    // actually settled, logging a phantom "would not settle").
    const openCount = async () => {
      const rows = this.rows();
      const n = await rows.count();
      let open = 0;
      for (let i = 0; i < n; i++) {
        const t = (await rows.nth(i).innerText().catch(() => '')).replace(/\s+/g, ' ');
        if (!/completed|waived|not applicable/i.test(t)) open++;
      }
      return open;
    };
    for (let pass = 0; pass < 20; pass++) {
      const rows = this.rows();
      const n = await rows.count();
      let actedThisPass = false;
      for (let i = 0; i < n; i++) {
        const row = rows.nth(i);
        const txt = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
        if (/completed|waived|not applicable/i.test(txt)) continue;
        const key = txt.slice(0, 80);
        if (stuck.has(key)) continue;                      // already tried and it would not settle
        const comp = row.locator('button, a.btn, [title]').filter({ hasText: /^\s*complete\s*$|complete/i }).first();
        const waive = row.locator('button, a.btn, [title]').filter({ hasText: /waive/i }).first();
        const act = (await comp.count()) ? comp : (await waive.count() ? waive : null);
        if (!act) { stuck.add(key); continue; }
        const isWaive = !(await comp.count());
        const before = await openCount();
        await act.click().catch(() => {});
        await this.page.waitForTimeout(600);
        // Row action -> SweetAlert2 confirm -> native window.prompt for a reason (handled by
        // _armDialogs). Confirm the popup; the prompt is auto-accepted; then the item settles async.
        await confirmAction(this.page, isWaive ? /waive|confirm|yes|proceed/i : /complete|confirm|yes|proceed/i, { reason: isWaive ? 'Waived by automation test' : undefined });
        // VERIFY the open-row count dropped (poll a few seconds for a slow round-trip). Only if it does
        // NOT drop is the item genuinely stuck.
        let dropped = false;
        for (let v = 0; v < 8; v++) {
          await this.page.waitForTimeout(1000);
          if ((await openCount()) < before) { dropped = true; break; }
        }
        if (dropped) settled++; else stuck.add(key);
        actedThisPass = true;
        break;   // grid re-rendered — restart the pass
      }
      if (!actedThisPass) break;
    }
    if (stuck.size) console.log(`  ⚠ ${stuck.size} clearance item(s) would not settle after Complete/Waive — F&F/close will stay gated`);
    return settled;
  }

  /** Back-compat alias — settle everything. */
  async settleAllMandatory() { return this.settleAll(); }

  /** A settled item must offer no Edit/Delete control (immutability, §8). */
  async expectSettledImmutable(title) {
    const row = this.rowByTitle(title);
    await expect(row, `the settled item "${title}"`).toBeVisible({ timeout: 10000 });
    const txt = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
    expect(txt, `"${title}" should be settled`).toMatch(/completed|waived|not applicable/i);
    const edit = row.locator('button, a').filter({ hasText: /edit|delete/i });
    const editable = await edit.count();
    expect(editable, `a settled item "${title}" should expose no Edit/Delete`).toBe(0);
  }
}

module.exports = { ExitTaskBoardPage };

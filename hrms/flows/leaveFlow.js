'use strict';

/**
 * Leave flow — shared helpers for the leave specs (admin side).
 *
 *   assignLeavePattern(page, code)   /leave-assignment-list → New Leave Assignment (Employee)
 *   selectOnBehalfEmployee(page, re) /leave-request-on-behalf employee picker
 *   leaveTypeSelect(page)            the select offering Casual/Medical Leave
 *   availableDays(page, code, type)  fresh read of "<n> d available" for an employee's leave type
 */
const { expect } = require('@playwright/test');
const { FormKit, waitVisible } = require('../pages/FormKit');

const BASE = process.env.HRMS_BASE_URL || 'https://hrms-test.progbiz.in';

/** A weekday `days` ahead (skip Sat/Sun so the leave has >0 working days), as YYYY-MM-DD. */
function futureWeekdayISO(days = 14) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Select an employee in an async-loading on-behalf dropdown (options stream in). */
async function selectOnBehalfEmployee(page, nameRe) {
  // Anchor on the picker's own "Choose employee" option rather than an xpath from the label — robust
  // to the current build's layout (filter selects above it) and to a slow employee-list load.
  const sel = page.locator('select').filter({ has: page.locator('option', { hasText: /Choose employee/i }) }).first();
  await expect(sel, 'the on-behalf Employee select should render').toBeVisible({ timeout: 30000 });
  await expect.poll(async () => (await sel.locator('option').count()), { timeout: 20000, message: 'employee options should load' }).toBeGreaterThan(5);
  const opt = (await sel.locator('option').allTextContents()).find(t => nameRe.test(t));
  expect(opt, `an on-behalf option matching ${nameRe}`).toBeTruthy();
  await sel.selectOption({ label: opt });
  await page.waitForTimeout(2500);
  return opt;
}

/** The on-behalf "Leave Type" select — the one offering Casual/Medical Leave. */
function leaveTypeSelect(page) {
  return page.locator('select').filter({ has: page.locator('option', { hasText: /Casual Leave|Medical Leave/i }) }).first();
}

/** Assign the "Standard Staff" leave pattern to the employee with this code; verify it took effect. */
async function assignLeavePattern(page, code, pattern = 'Standard Staff') {
  const fk = new FormKit(page);
  await page.goto(`${BASE}/leave-assignment-list`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.locator('a, button, [role="button"]').filter({ hasText: /^\s*New Leave Assignment\s*$/i }).first().click();
  const form = await fk.scope({ ready: 'select' });

  await fk.setSelect(fk.selectWithOption(form, 'Tenant'), 'Employee', 'Assignment Type', { loose: true });
  await page.waitForTimeout(1200);
  await fk.pickByOption(form, `[${code}]`, 'Employee (target)');
  await fk.setSelect(fk.selectWithOption(form, pattern), pattern, 'Leave Pattern', { loose: true });

  const assignBtn = fk.saveButton(form, /^\s*assign\s*$|save|submit/i);
  const via = await fk.saveAndConfirm(assignBtn, { name: 'Assign', successRe: /success|assigned|saved|created|added/i });

  // Persisted check (functional): the employee now has selectable leave types with balance.
  await page.goto(`${BASE}/leave-request-on-behalf`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  await selectOnBehalfEmployee(page, new RegExp(`\\[${code}\\]`));
  const lt = leaveTypeSelect(page);
  await expect(lt, 'a Leave Type select should appear for the assigned employee').toBeVisible({ timeout: 20000 });
  const types = (await lt.locator('option').allTextContents()).map(t => t.trim()).filter(t => !/^choose/i.test(t));
  expect(types.length, `the assigned employee should have leave types (got: ${JSON.stringify(types)})`).toBeGreaterThan(0);
  return { via, types };
}

/**
 * Fresh read of an employee's available days for a leave type (admin, on-behalf page). Re-opens
 * the page and re-selects the employee so the balance is re-fetched from the server.
 */
async function availableDays(page, code, typeRe = /Casual Leave/i) {
  await page.goto(`${BASE}/leave-request-on-behalf`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await selectOnBehalfEmployee(page, new RegExp(`\\[${code}\\]`));
  const opt = (await leaveTypeSelect(page).locator('option').allTextContents()).find(t => typeRe.test(t)) || '';
  return Number((opt.match(/(\d+)\s*d available/i) || [])[1] ?? NaN);
}

/**
 * Admin "Apply Leave for Employee" → Apply and Approve, 1 day of `typeName` on `day`.
 * `typeName` defaults to Casual Leave; pass a different type (e.g. Medical Leave) when another step
 * in the same run needs the Casual balance (a new employee's auto-assigned pattern grants only a
 * couple of days per type). Fails on a refusal; verifies that type's balance drops by 1 on a fresh
 * read. → { day, before, after }
 */
async function applyOnBehalf(page, code, day, typeName = 'Casual Leave') {
  const fk = new FormKit(page);
  const typeRe = new RegExp(typeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const nameRe = new RegExp(`\\[${code}\\]`);
  await page.goto(`${BASE}/leave-request-on-behalf`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 12000 }).catch(() => {});
  await selectOnBehalfEmployee(page, nameRe);
  const lt = leaveTypeSelect(page);
  await expect(lt, 'Leave Type select should be present').toBeVisible({ timeout: 20000 });
  const casual = (await lt.locator('option').allTextContents()).find(t => typeRe.test(t));
  expect(casual, `${typeName} with an available balance`).toBeTruthy();
  const before = Number((casual.match(/(\d+)\s*d available/i) || [])[1] ?? NaN);
  expect(Number.isNaN(before), `${typeName} should show "<n> d available"`).toBe(false);
  await lt.selectOption({ label: casual });
  await page.waitForTimeout(1500);
  await fk.setInput(page.getByText(/Start Date \*/i).first().locator('xpath=following::input[@type="date"][1]'), day, 'Start Date');
  await fk.setInput(page.getByText(/End Date \*/i).first().locator('xpath=following::input[@type="date"][1]'), day, 'End Date');
  await fk.setInput(page.locator('#onbehalf-reason'), 'Personal work — applied by HR on the employee\'s behalf', 'Reason');
  // The form enables "Apply and Approve" once it is valid (client-side, debounced) — wait for it so a
  // fractional-second validation lag is not read as a dead button. A permanently-disabled button means
  // the employee has no balance for this type (e.g. a reused employee whose days are spent).
  const applyBtn = page.locator('button, a.btn').filter({ hasText: /Apply and Approve/i }).first();
  await expect(applyBtn, `"Apply and Approve" should enable once valid — if it stays disabled, ${typeName} has no available balance for this employee`).toBeEnabled({ timeout: 15000 });
  await applyBtn.click();
  // A SweetAlert CONFIRMATION appears first — "Apply and Approve? … Balance after: 0. The leave is
  // approved at once and the balance is updated. [Yes, Apply and Approve] [Cancel]" — and MUST be
  // confirmed for the leave to submit. Its PROMPT text already contains "the balance is updated", so
  // the old loop (which checked the success phrase BEFORE clicking confirm) matched the prompt, broke
  // immediately, and never clicked "Yes, Apply and Approve" — the leave silently never submitted while
  // the test believed it had (verified 2026-12-15). Click the confirm FIRST, then wait for the DISTINCT
  // result toast ("Leave applied for <name> and approved — their balance is updated").
  // Confirm the dialog by clicking "Yes, Apply and Approve" whenever it is visible — a single click can
  // land mid-fade-in and be swallowed by SweetAlert, so RE-CLICK it each loop until the dialog is gone.
  // NEVER treat dialog text as success: the prompt itself contains "balance is updated", so the only
  // trustworthy proof is the balance drop asserted below (verified 2026-12-15). A refusal still throws.
  await expect(page.locator('.swal2-confirm')
    .or(page.getByRole('button', { name: /Yes,?\s*Apply and Approve/i })).first(),
    'the "Apply and Approve?" confirmation should appear').toBeVisible({ timeout: 15000 });
  const resultRe = /Leave applied for .+ and approved|their balance is updated/i;   // result toast, not the prompt
  let said = '', confirmed = false;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const ok = page.locator('.swal2-confirm');
    if (await ok.isVisible().catch(() => false)) { await ok.click().catch(() => {}); confirmed = true; }
    said = (await page.locator('.swal2-popup, .toast, .toast-body, [role="alert"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
    if (/conflict|overlap|insufficient|exceed|not enough/i.test(said)) throw new Error(`"Apply and Approve" was refused: "${said}"`);
    if (resultRe.test(said)) break;   // result toast seen — nice-to-have; the balance drop below is the real gate
    await page.waitForTimeout(400);
  }
  expect(confirmed, 'the "Apply and Approve?" confirmation dialog should have appeared and been confirmed').toBe(true);
  // The REAL proof the leave applied+approved: its balance drops by 1 on a fresh server read. Poll up to
  // ~45 s (the commit lags the dialog, and much more on a loaded tenant). Each availableDays() re-opens
  // the page (~several s), ~8-10 reads. If it never drops, this fails and surfaces a real balance defect.
  let after = await availableDays(page, code, typeRe);
  const deadlineBal = Date.now() + 45000;
  while (after !== before - 1 && Date.now() < deadlineBal) {
    await page.waitForTimeout(3000);
    after = await availableDays(page, code, typeRe);
  }
  expect(after, `${typeName} available should drop from ${before} to ${before - 1} after the approved on-behalf leave`).toBe(before - 1);
  return { day, before, after };
}

// ── Employee self-service (run inside a withUser() session) ──

/** My Leave renders "Loading balances…" / "Loading…" placeholders first — wait until both are gone. */
async function waitMyLeaveLoaded(page) {
  await expect(page.getByText(/Loading balances|^\s*Loading\.{0,3}…?\s*$/i).first(),
    'My Leave should finish loading its balances and requests').toBeHidden({ timeout: 45000 }).catch(() => {});
}

/** Employee: fresh My Leave load → { available, balance, reserved, used } for a leave type. */
async function myBalance(page, type) {
  await new FormKit(page).gotoReady(`${BASE}/ess/leave`, { ready: /My Leave Requests/i });
  await waitMyLeaveLoaded(page);
  const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const m = text.match(new RegExp(`${type}.*?(\\d+) available Balance (\\d+) Reserved (\\d+) Used (\\d+)`));
  expect(m, `My Leave should show a ${type} balance card`).toBeTruthy();
  return { available: Number(m[1]), balance: Number(m[2]), reserved: Number(m[3]), used: Number(m[4]) };
}

/** Employee: fresh My Leave load → the "My Leave Requests" row for this request's date (dd/mm/yyyy). */
async function myRequestRow(page, dayISO) {
  const [y, m, d] = dayISO.split('-');
  const shown = `${d}/${m}/${y}`;
  await new FormKit(page).gotoReady(`${BASE}/ess/leave`, { ready: /My Leave Requests/i });
  await waitMyLeaveLoaded(page);
  await page.locator('table tbody tr').filter({ hasText: shown }).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  const rows = await page.$$eval('table tbody tr', t => t.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  return { text: rows.find(r => r.includes(shown)) || '' };
}

/**
 * Employee: My Leave → Apply for Leave → type, description, Full Day, date → Apply (fails on a real
 * refusal). If the requested date is a holiday, already booked, or outside the leave pattern, it
 * shifts to the next valid weekday. Returns the date actually applied (may differ from `day`).
 */
async function employeeApplies(page, { type, reason, day }) {
  const fk = new FormKit(page);
  // Use My Leave if it is already open (e.g. right after reading the balance) — loading it a second
  // time straight away has hung on the app's full-page spinner. Navigate only when not already there.
  const applyBtn = page.locator('a, button').filter({ hasText: /^\s*Apply for Leave\s*$/ }).first();
  if (!/\/ess\/leave/.test(page.url()) || !(await waitVisible(applyBtn, 5000))) {
    await fk.gotoReady(`${BASE}/ess/leave`, { ready: /My Leave Requests/i, timeout: 45000 });
  }
  await expect(applyBtn, '"Apply for Leave" should be offered on My Leave').toBeVisible({ timeout: 30000 });
  await applyBtn.click();
  await expect(page, 'Apply for Leave opens the leave request page').toHaveURL(/\/leave-request/, { timeout: 20000 });
  await fk.setSelect(page.locator('select').filter({ has: page.locator('option', { hasText: type }) }).first(), type, 'Leave Type');
  await fk.setInput(page.locator('#remarks'), reason, 'Description');
  await page.locator('button, label').filter({ hasText: /^\s*Full Day\s*$/ }).first().click();
  // The app disables Apply for date rules a fixed offset can't predict — the date is a company
  // HOLIDAY, the employee ALREADY has a request on it, or it falls outside the assigned leave
  // pattern/period. Those aren't failures, just unusable dates: shift to the next valid weekday and
  // retry, and return the date actually applied so the caller can locate the request row.
  const startField = () => page.getByText(/Start Date \*/).first().locator('xpath=following::input[@type="date"][1]');
  const endField = () => page.getByText(/End Date \*/).first().locator('xpath=following::input[@type="date"][1]');
  const nextWeekday = iso => { const dt = new Date(`${iso}T00:00:00`); do { dt.setDate(dt.getDate() + 1); } while (dt.getDay() === 0 || dt.getDay() === 6); return dt.toISOString().slice(0, 10); };
  const submitBtn = page.locator('button').filter({ hasText: /^\s*Apply\s*$/ }).first();

  const readPolicy = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ').match(/Policy check.{0,180}/)?.[0] || '';
  // The policy check is ASYNC and lags under full-run load; a fixed wait raced it and mis-read Apply
  // as disabled on every date. Treat a verdict as SETTLED only once it clearly checks out or blocks.
  const settled = pol => /Everything checks out|holiday|already have|no active leave pattern|insufficient|not enough|exceed|not eligible/i.test(pol);
  let used = day;
  for (let tries = 0; tries < 20; tries++) {
    await fk.setInput(startField(), used, 'Start Date');
    await fk.setInput(endField(), used, 'End Date');
    let policy = '';
    for (let w = 0; w < 12 && !settled(policy); w++) { await page.waitForTimeout(1000); policy = await readPolicy(); }   // wait for the verdict to settle
    // A balance/eligibility block is a REAL failure — never paper over it by shifting dates.
    expect(policy, 'the policy check should not block the request for a balance/eligibility reason')
      .not.toMatch(/insufficient|not enough|exceed|no (?:casual|medical|leave)\s*balance|not eligible/i);
    if (/Everything checks out/i.test(policy) && !(await submitBtn.isDisabled().catch(() => true))) break;   // bookable date
    // Blocked: shift only for a recognised date rule; otherwise surface the reason.
    if (!/holiday|already have|no active leave pattern|weekend|working day|notice/i.test(policy) && tries > 6) {
      throw new Error(`Apply stayed disabled with no shiftable date reason: "${policy}"`);
    }
    used = nextWeekday(used);
  }
  expect(await submitBtn.isDisabled().catch(() => true), `could not find a bookable leave date near ${day} (holidays / existing requests / leave pattern)`).toBe(false);
  await submitBtn.click();
  // Success = the app's confirmation toast OR the request landing in "My Leave Requests". The toast
  // can flash too fast to catch, but the applied row is a durable signal — accept either.
  const [y, mo, d] = String(used).split('-');
  const shownDate = (y && mo && d) ? `${d}/${mo}/${y}` : '';
  const landed = async () => (shownDate ? await page.locator('table tbody tr').filter({ hasText: shownDate }).count().catch(() => 0) : 0) > 0;
  let said = '', done = false;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    said = (await page.locator('.swal2-popup, .toast, [role="alert"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ');
    if (/conflict|overlap|insufficient|exceed|not allowed|failed|error/i.test(said)) throw new Error(`the leave request was refused: "${said}"`);
    if (/success|submitted|applied|sent for approval/i.test(said) || await landed()) { done = true; break; }
    const ok = page.locator('.swal2-confirm');
    if (await ok.isVisible().catch(() => false)) await ok.click().catch(() => {});
    await page.waitForTimeout(500);
  }
  expect(done, 'the app should confirm the leave request (toast, or the request appearing in My Leave Requests)').toBe(true);
  return used;
}

/**
 * Manager (admin page): find the employee's Pending request on Leave Approval — rows show only the
 * FIRST name, so each candidate row's View details is opened until one carries `reason` — then
 * "Approve" → "Yes, Approve". One page load, waiting for the row; reload only if it isn't there.
 */
async function findPendingRequest(page, firstName, reason) {
  const firstCell = new RegExp(`^\\s*\\d+\\s+${firstName}\\b`);
  let target = -1;
  await expect.poll(async () => {
    await new FormKit(page).gotoReady(`${BASE}/leave-approval`, { ready: 'table tbody tr' });
    await page.locator('table tbody tr').filter({ hasText: new RegExp(`\\b${firstName}\\b`) }).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const rows = await page.$$eval('table tbody tr', t => t.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    for (const { i } of rows.map((t, i) => ({ t, i })).filter(x => firstCell.test(x.t) && /\bPending\b/.test(x.t))) {
      const row = page.locator('table tbody tr').nth(i);
      await row.locator('[title="View details"]').or(row.locator('button, a').filter({ hasText: /View details/i })).first().click();
      const dlg = page.locator('.modal.show, .offcanvas.show').first();
      await expect(dlg, 'the leave details open').toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(1000);
      const details = (await dlg.innerText()).replace(/\s+/g, ' ');
      const matched = details.includes(reason);   // decide BEFORE closing — the close must never gate the match
      // Close best-effort: the modal's close is an icon (.btn-close, no "Close" text), so the old
      // text-only button match missed it and the hard toBeHidden() assertion then threw and failed the
      // whole poll — even though the right request had been found. Try several closers, then move on.
      await dlg.locator('.btn-close, [data-bs-dismiss="modal"], [aria-label="Close" i]')
        .or(dlg.locator('button').filter({ hasText: /^\s*(Close|Cancel|×|✕)\s*$/ })).first()
        .click({ timeout: 4000 }).catch(() => page.keyboard.press('Escape').catch(() => {}));
      await dlg.waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
      if (matched) { target = i; return true; }
    }
    return false;
  }, { timeout: 90000, intervals: [10000], message: `Leave Approval should list ${firstName}'s request "${reason}"` }).toBe(true);
  return target;
}

/**
 * Manager (admin page): find the employee's Pending request on Leave Approval — rows show only the
 * FIRST name, so each candidate row's View details is opened until one carries `reason` — then
 * "Approve" → "Yes, Approve".
 */
async function managerApproves(page, firstName, reason) {
  const target = await findPendingRequest(page, firstName, reason);
  await page.locator('table tbody tr').nth(target).locator('button, a').filter({ hasText: /^\s*Approve\s*$/ }).first().click();
  const dlg = page.locator('.modal.show, [role="dialog"], .swal2-popup').filter({ hasText: /Approve Leave Request\?/i }).first();
  await expect(dlg, '"Approve Leave Request?" confirmation').toBeVisible({ timeout: 10000 });
  await dlg.locator('button').filter({ hasText: /^\s*(Yes,?\s*)?Approve\s*$/i }).first().click();
  await expect(dlg, 'the approval confirmation closes').toBeHidden({ timeout: 20000 });
}

/**
 * Manager rejects the employee's Pending request (matched by `reason`): "Reject" → fill any required
 * reason → confirm. Same row-finding as the approve path.
 */
async function managerRejects(page, firstName, reason) {
  const target = await findPendingRequest(page, firstName, reason);
  await page.locator('table tbody tr').nth(target).locator('button, a').filter({ hasText: /^\s*Reject\s*$/ }).first().click();
  // Reject opens an "Add Reason for Rejection" modal with a required Reason textarea → Save.
  const dlg = page.locator('.modal.show, [role="dialog"]').filter({ hasText: /Reason for Rejection|Add Reason/i }).first();
  await expect(dlg, 'the "Add Reason for Rejection" dialog opens').toBeVisible({ timeout: 10000 });
  await dlg.locator('textarea, input[type="text"]').first().fill('Rejected in testing — alternative cover arranged (automation).');
  await dlg.locator('button').filter({ hasText: /^\s*Save\s*$/i }).first().click();
  await expect(dlg, 'the rejection dialog closes').toBeHidden({ timeout: 20000 });
}

module.exports = {
  BASE, futureWeekdayISO, selectOnBehalfEmployee, leaveTypeSelect, assignLeavePattern, availableDays,
  applyOnBehalf, waitMyLeaveLoaded, myBalance, myRequestRow, employeeApplies, managerApproves, managerRejects,
};

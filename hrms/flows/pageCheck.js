'use strict';

/**
 * Generic positive check for one HRMS page — the same for every page in the linear run.
 *
 * Opens the page ONCE (reloads only if it comes up blank) and asserts:
 *   1. it stays on the page — not bounced to /login, not "Sorry, there's nothing at this address";
 *   2. no application error (Blazor error bar / "An unhandled error has occurred");
 *   3. it finishes loading — "Loading…" placeholders and skeleton rows clear;
 *   4. it has a visible page heading;
 *   5. every list/table on it renders (header + rows or the page's own empty-state row).
 * Returns a short summary (heading, tables, rows) for the run log.
 */
const { expect } = require('@playwright/test');
const { waitAppReady } = require('../pages/FormKit');

const BASE = process.env.HRMS_BASE_URL || 'https://hrms-test.progbiz.in';

/**
 * Detect an application CRASH / blocker screen — the "Oops, something went wrong" style error page
 * the app shows on a server fault (often with an error code and a "contact admin" line), or the
 * Blazor error bar. Returns { blocked, code, snippet }. A blocker is distinct from a normal test
 * failure: the page/flow could not run because the app itself errored.
 */
async function detectBlocker(page) {
  // Blazor's built-in error bar (shown on an unhandled client error).
  const blazor = await page.locator('#blazor-error-ui:visible').count().catch(() => 0);
  if (blazor) return { blocked: true, code: '', snippet: 'Blazor error bar — An unhandled error has occurred' };

  const text = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
  // Two signals required so ordinary copy that happens to say "something went wrong" doesn't trip it.
  const oops = /(oops[!,.\s]|something went wrong|we(?:'re| are) sorry|an (?:unexpected )?error (?:has )?occurred|unexpected error|unhandled (?:error|exception)|500 - internal)/i.test(text);
  const hint = /(contact (?:your )?(?:admin|administrator|support|the administrator)|try again (?:later)?|error\s*(?:code|reference|ref|id)|reference\s*(?:code|id|number|no)|trace\s*id|support\s*(?:code|id))/i.test(text);
  if (oops && hint) {
    const rawCode = (text.match(/(?:error\s*(?:code|reference|ref|id)|reference(?:\s*(?:code|id|number|no))?|trace\s*id|support\s*(?:code|id)|code)\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9._-]{3,})/i) || [])[1] || '';
    const code = rawCode.replace(/[.\-_]+$/, '');   // drop trailing punctuation (e.g. "ERR-50231.")
    return { blocked: true, code, snippet: text.slice(0, 180) };
  }
  return { blocked: false };
}

/**
 * Throw a clearly-labelled BLOCKER error if `page` is showing an app crash / "contact admin" screen.
 * The "BLOCKER —" prefix lets the linear run count these apart from ordinary failures.
 */
async function assertNoBlocker(page, label) {
  const b = await detectBlocker(page);
  if (b.blocked) {
    const where = label ? `"${label}"` : page.url();
    throw new Error(`BLOCKER — ${where}: the app showed an error/"contact admin" screen${b.code ? ` (code ${b.code})` : ''} — "${b.snippet}"`);
  }
}

async function checkPage(page, entry) {
  const url = `${BASE}/${entry.route}`;
  const isBlank = async () => ((await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim().length < 40);

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  if (await isBlank()) {   // Blazor occasionally paints nothing on first load — one reload, no more
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  }

  // 0. Blocker: the app crashed into an "Oops / something went wrong / contact admin" screen.
  await assertNoBlocker(page, entry.label);

  // 1. Stayed on the page.
  expect(page.url(), `${entry.label}: should not be bounced to the login page`).not.toMatch(/\/login(\?|$)/i);
  await expect(page.getByText(/Sorry, there's nothing at this address/i), `${entry.label}: the route should exist`).toHaveCount(0);

  // 3. Finished loading — the SPA's full-screen overlay `<div id="loader">` clears (identified by id,
  //    so the class selectors below miss it; reloads once if it hung), then "Loading…" text and any
  //    class-based spinner graphics clear too.
  await waitAppReady(page);
  await expect(page.getByText(/^\s*Loading(\s+\w+)?\s*(\.{3}|…)?\s*$/i).first(), `${entry.label}: the page should finish loading`)
    .toBeHidden({ timeout: 45000 });
  await expect(page.locator('.spinner-border:visible, .spinner-grow:visible, [class*="spinner" i]:visible, [class*="loader" i]:visible').first(),
    `${entry.label}: loading spinners should clear`).toBeHidden({ timeout: 45000 });

  // 2. No application error.
  await expect(page.locator('#blazor-error-ui:visible'), `${entry.label}: no application error bar`).toHaveCount(0);
  await expect(page.getByText(/An unhandled error has occurred|Unhandled exception/i), `${entry.label}: no unhandled error`).toHaveCount(0);

  // 4. A visible page heading in the content area. Heavy pages (e.g. Recruitment) render the heading
  //    a beat late and briefly shift the content left (under the sidebar) before the layout settles,
  //    so a one-shot read can see "" even though the page is fine. Poll until a heading appears.
  const readHeading = () => page.evaluate(() => {
    const txt = e => (e.innerText || '').replace(/\s+/g, ' ').trim();
    // Exclude the sidebar/nav by ANCESTOR (robust to collapsed vs expanded width — a fixed x-threshold
    // wrongly dropped real content headings at left≈100 when the sidebar was collapsed), plus a light
    // left guard so a stray off-canvas element doesn't count.
    const inNav = e => !!e.closest('nav, aside, [class*="sidebar" i], [class*="side-nav" i], [class*="side-menu" i]');
    const ok = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left > 60 && !inNav(e); };
    // Current build renders the page title in a TOPBAR (<h1 class="topbar-page-title">); prefer it,
    // then any content heading, then a card title.
    const prefer = [...document.querySelectorAll('.topbar-page-title, [class*="topbar-page-title" i], .page-title, h1, h2')].find(e => ok(e) && txt(e));
    if (prefer) return txt(prefer).slice(0, 80);
    const any = [...document.querySelectorAll('h3, h4, h5, .card-title, .breadcrumb')].find(e => ok(e) && txt(e));
    if (any) return txt(any).slice(0, 80);
    // Last resort: the breadcrumb's final crumb names the page even before the title paints.
    const crumbs = [...document.querySelectorAll('.breadcrumb li, [class*="breadcrumb" i] li, [class*="breadcrumb" i] a')].filter(e => ok(e) && txt(e));
    return crumbs.length ? txt(crumbs[crumbs.length - 1]).slice(0, 80) : '';
  });
  let heading = await readHeading();
  // The Blazor tenant can paint the topbar/title a long beat late under load — poll generously.
  for (let waited = 0; !heading && waited < 40000; waited += 1000) {
    await page.waitForTimeout(1000);
    heading = await readHeading();
  }
  expect(heading, `${entry.label}: the page should show a heading`).not.toBe('');

  // 5. Lists render: each visible table shows its header; rows (data or an empty-state row) get up to
  //    20 s to arrive on this same load. A loaded list with no rows at all is noted as "empty list".
  const readTables = () => page.evaluate(() => [...document.querySelectorAll('table')]
    .filter(t => t.getBoundingClientRect().width > 0)
    .map(t => ({
      hasThead: !!t.querySelector('thead'),
      headers: [...t.querySelectorAll('thead th')].map(th => th.innerText.trim()).filter(Boolean).length,
      rows: [...t.querySelectorAll('tbody tr')].filter(r => (r.innerText || '').trim()).length,
      first: ((t.querySelector('tbody tr') || {}).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    })));
  let tables = await readTables();
  for (let waited = 0; tables.some(t => t.rows === 0) && waited < 20000; waited += 1000) {
    await page.waitForTimeout(1000);
    tables = await readTables();
  }
  // Only a real data GRID (one with a <thead>) must show column headers. Some pages also render a
  // header-less layout/summary table (e.g. Payroll Policies' second table) — that is not a grid and
  // is not asserted on.
  for (const [i, t] of tables.entries()) {
    if (!t.hasThead) continue;
    expect(t.headers, `${entry.label}: data table ${i + 1} should show its column headers`).toBeGreaterThan(0);
  }
  const rowCount = tables.reduce((n, t) => n + t.rows, 0);
  const empty = tables.filter(t => t.rows === 0).length;
  return { heading, tables: tables.length, rows: rowCount, empty, firstRow: tables[0] ? tables[0].first : '' };
}

module.exports = { checkPage, assertNoBlocker, detectBlocker };

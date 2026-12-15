'use strict';

/**
 * Login page object for the HRMS build (https://hrms-test.progbiz.in, company pbhrms).
 * Same 3-field SPA login as the other ProgBiz tenants:
 * #companycode / #signin-username / #signin-password.
 */
class HrmsLoginPage {
  /**
   * @param {import('@playwright/test').Page} page
   */
  constructor(page) {
    this.page = page;
    this.baseUrl = process.env.HRMS_BASE_URL || 'https://hrms-test.progbiz.in';

    this.companyInput  = page.locator('#companycode').or(
                         page.locator('input[name="company_code"]')).or(
                         page.locator('input[id*="company" i]')).first();
    this.usernameInput = page.locator('#signin-username').or(
                         page.locator('input[name="username"]')).or(
                         page.locator('input[id*="user" i]')).first();
    this.passwordInput = page.locator('#signin-password').or(
                         page.locator('input[type="password"]')).first();
    this.submitBtn     = page.locator('button[type="submit"]').or(
                         page.locator('input[type="submit"]')).or(
                         page.getByRole('button', { name: /login|sign in/i })).first();
  }

  /**
   * Robust login with retries (SPA form renders slowly on first hit).
   * Defaults come from env so specs never hardcode credentials:
   * HRMS_COMPANY_CODE / HRMS_USERNAME / HRMS_PASSWORD.
   */
  async login(
    // HRMS has its own tenant: never fall back to the ERP login (COMPANY_CODE /
    // CRM_USERNAME / PASSWORD point at the ERP tenant, e.g. onetouch_test).
    // Defaults match the tenant the HRMS suite targets: company pbhrms, user amit.
    company  = process.env.HRMS_COMPANY_CODE || 'pbhrms',
    username = process.env.HRMS_USERNAME     || 'amit',
    password = process.env.HRMS_PASSWORD,
  ) {
    if (!password) {
      throw new Error(`HRMS_PASSWORD is not set — add it to .env (HRMS target: ${this.baseUrl}, company "${company}", user "${username}").`);
    }
    console.log(`\n  🔐 HrmsLoginPage: logging in "${username}" @ "${company}"`);
    let lastErr;
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        // The HRMS app downloads ~10 MB before it draws the form: usually ~5 s, but
        // at slow moments 40 s+ (seen 2026-10-10). Wait generously, and treat a
        // redirect away from /login as success — a slow earlier attempt may have
        // signed in after all, and /login then never shows the form again.
        await this.page.goto(`${this.baseUrl}/login`, { waitUntil: 'domcontentloaded', timeout: 90000 });
        // Wait for the form (or an already-signed-in redirect). The build has TWO login states:
        //   1. company step — #companycode visible first, then username/password appear;
        //   2. company remembered — company shows as a "PB · pbhrms · Change" card with #companycode
        //      HIDDEN, and #signin-username / #signin-password are visible directly.
        // So the form is ready when EITHER the company field OR the username field is visible. (Only
        // waiting on #companycode wrongly declared a perfectly rendered step-2 form "blank".) If the
        // ~10 MB bundle genuinely stalls, one hard reload re-fetches it. (each branch settles to a
        // value, so the losing one can't fail later unhandled)
        const waitForForm = (ms) => Promise.race([
          this.companyInput.waitFor({ state: 'visible', timeout: ms }).then(() => 'form', () => null),
          this.usernameInput.waitFor({ state: 'visible', timeout: ms }).then(() => 'form', () => null),
          this.page.waitForURL((u) => !/\/login/i.test(String(u)), { timeout: ms }).then(() => 'signed-in', () => null),
        ]);
        let state = await waitForForm(45000);
        for (let r = 0; !state && r < 2; r++) {
          console.log(`  ↻ login form not visible — hard-reload ${r + 1}/2`);
          await this.page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => {});
          state = await waitForForm(45000);
        }
        if (!state) throw new Error('HRMS login form did not appear within ~135 s (incl. 2 reloads)');
        if (state === 'signed-in') {
          console.log(`  ✅ Already signed in — URL: ${this.page.url()}`);
          return;
        }
        // Company step only when the company field is actually shown; when the build remembers the
        // company it collapses to a card and the field is hidden — filling it would hang. (The suite
        // is single-tenant pbhrms, so a remembered company is always the right one.)
        if (await this.companyInput.isVisible().catch(() => false)) {
          await this.companyInput.fill(company);
        }
        await this.usernameInput.waitFor({ state: 'visible', timeout: 30000 });
        await this.usernameInput.fill(username);
        await this.passwordInput.fill(password);
        await this.submitBtn.click();
        // The server can take a while to process the sign-in and redirect when it is under load/slow;
        // wait generously (was 30 s — too short on a degraded tenant) before treating it as a failure.
        await this.page.waitForFunction(() => !window.location.href.includes('/login'), { timeout: 90000 });
        console.log(`  ✅ Logged in — URL: ${this.page.url()}`);
        return;
      } catch (e) {
        lastErr = e;
        // If the app rejected the credentials or LOCKED the account, stop immediately — retrying only
        // deepens a lockout. Surface the exact reason so it is obvious (e.g. a locked approver account).
        const msg = (await this.page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
        const reason = (msg.match(/\b(locked|invalid|incorrect|wrong|disabled|not found|too many attempts)\b[^.]{0,50}/i) || [])[0];
        if (reason && /\/login/i.test(this.page.url())) {
          throw new Error(`login for "${username}" was refused — the page says: "${reason.trim()}". (If "locked", an admin must unlock the account; avoid repeated failed logins.)`);
        }
        console.log(`  ⏳ Login attempt ${attempt} failed — waiting before retry`);
        await this.page.waitForTimeout(8000);   // let a slow/degraded tenant recover between attempts
      }
    }
    throw lastErr;
  }

  /** Navigate to an HRMS route after login, waiting for the SPA to settle. */
  async open(route) {
    await this.page.goto(`${this.baseUrl}/${route.replace(/^\//, '')}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await this.page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  }
}

module.exports = { HrmsLoginPage };

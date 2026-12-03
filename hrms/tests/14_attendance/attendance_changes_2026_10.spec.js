'use strict';
/* global document */

/**
 * Attendance change pack "HRMS Attendance — What's New for Testing" (25 Sep – 10 Oct 2026).
 * The checks here need no punches and no second login; each title quotes the pack's card ID.
 * Everything was observed on hrms-test (pbhrms) on 6–7 Nov 2026 as amit.
 *
 * Nothing is saved except where a test owns the record (ownedShifts deletes it in teardown).
 * Two checks are expected to FAIL until their bugs are fixed:
 *   CHG-SHF-01b — Fully Flexible still labels the field "Minimum Hours for Full Day".
 *   CHG-ESS-02b — My Attendance › History defaults To = end of month instead of today.
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { ShiftRulesPage } = require('../../pages/attendance/ShiftRulesPage');
const { RosterPage } = require('../../pages/attendance/RosterPage');
const { ReportPackPage } = require('../../pages/attendance/ReportPackPage');
const { LateEarlyRequestsPage } = require('../../pages/attendance/LateEarlyRequestsPage');
const { AttendanceRegularizationPage } = require('../../pages/attendance/AttendanceRegularizationPage');
const { GeofencePage } = require('../../pages/attendance/GeofencePage');
const { EssAttendancePage } = require('../../pages/ess/EssAttendancePage');
const { BasePage } = require('../../pages/BasePage');
const { todayIn } = require('../../flows/attendanceDates');
const { RUN_ID } = require('../../data/naming');

const { BUSINESS_TZ, knownDataRange } = data;
const today = () => todayIn(BUSINESS_TZ);
const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "4h 30m" / "45m" / "8h" → minutes; "-" or empty → -1 (sorts below 0m). */
const minutes = t => {
  if (!t || /^[-—]$/.test(t.trim())) return -1;
  return Number(t.match(/(\d+)h/)?.[1] || 0) * 60 + Number(t.match(/(\d+)m/)?.[1] || 0);
};

/** A labelled checkbox (Bootstrap form-check) on the current page. */
const checkbox = (page, label) =>
  page.locator('.main-content .form-check, .main-content div[class*="col"]')
    .filter({ has: page.locator('label', { hasText: new RegExp(`^\\s*${label}\\s*$`) }) })
    .locator('input[type="checkbox"]').first();

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — Shifts & Rules (new shift form, nothing saved)', () => {
  test.describe.configure({ mode: 'parallel' });

  test('CHG-SHF-01 day-length fields use the new names', async ({ page }) => {
    const s = new ShiftRulesPage(page);
    await s.openNew();
    for (const l of ['Absent Threshold', 'Maximum Counted Hours', 'Standard Working Hours', 'Minimum Hours for Full Day']) {
      await expect(s.group(l), `"${l}" field`).toBeVisible();
    }
    const main = page.locator('.main-content');
    for (const old of ['Minimum Working Duration', 'Maximum Working Duration', 'Full Day Duration', 'Half-Day Threshold']) {
      await expect(main.getByText(old, { exact: true }), `old name "${old}" is gone`).toHaveCount(0);
    }
    await s.cancel();
  });

  test('CHG-SHF-01b Fully Flexible shows "Minimum Hours for Half Day" (known bug: still "Full Day")', async ({ page }) => {
    test.info().annotations.push({ type: 'bug', description: 'BUG-01 in the 6 Nov 2026 change-pack report' });
    const s = new ShiftRulesPage(page);
    await s.openNew();
    await s.setSelect('Type', 'Flexible');
    await s.setSelect('Flexible Mode', 'Fully Flexible');
    await expect(s.group('Minimum Hours for Half Day')).toBeVisible();
    await s.setSelect('Flexible Mode', 'Windowed');
    await expect(s.group('Minimum Hours for Full Day')).toBeVisible();
    await s.cancel();
  });

  test('CHG-SHF-02 Fully Flexible: Maximum Counted Hours below Standard Working Hours is refused', async ({ page, ownedShifts }) => {
    const s = new ShiftRulesPage(page);
    const name = `PWATT CHG02 ${RUN_ID}`;
    await s.openNew();
    await s.fill({ name, type: 'Flexible', flexibleMode: 'Fully Flexible',
      durations: { 'Standard Working Hours': [8, 0], 'Maximum Counted Hours': [7, 0] } });
    ownedShifts.add(name);   // safety net if the refusal does not happen
    const text = await s.saveExpectRefusal();
    expect(text).toContain('Maximum Counted Hours (7h) cannot be less than');
    expect(text).toContain('8h, the Standard Working Hours');
    await s.cancel();
  });

  test('CHG-SHF-03 Break Deduction: Actual by default; Fixed shows "Deduct Break After" with its hint', async ({ page }) => {
    const s = new ShiftRulesPage(page);
    await s.openNew();
    await expect(s.field('Break Deduction').locator('option')).toHaveText(['Actual', 'Fixed']);
    await expect(s.field('Break Deduction').locator('option:checked')).toHaveText('Actual');
    await expect(s.group('Deduct Break After')).toHaveCount(0);
    await s.setDuration('Break Duration', 1, 0);
    await s.setSelect('Break Deduction', 'Fixed');
    await expect(s.group('Deduct Break After')).toBeVisible();
    await expect(s.group('Deduct Break After')).toContainText(/half the standard working hours/i);
    await s.cancel();
  });

  test('CHG-SHF-04 / ATT-03 work on weekly off / holiday is "Allowed" by default; worked off-day note shown', async ({ page }) => {
    // 2026.11.1 replaced the two "Allow work on …" checkboxes with three-way selects.
    const s = new ShiftRulesPage(page);
    await s.openNew();
    await s.goToTab('Working Days');
    await expect(page.locator('.main-content').getByText('Holidays & Weekly-offs')).toBeVisible();
    for (const l of ['Work on weekly off', 'Work on holiday']) {
      await expect(s.field(l).locator('option'), l).toHaveText(['Allowed', 'Allowed with an approved request', 'Not allowed']);
      await expect(s.field(l).locator('option:checked'), l).toHaveText('Allowed');
    }
    await expect(page.locator('.main-content')).toContainText(
      'A worked weekly-off or holiday is never marked late, early, half-day or absent and earns no penalty');
    await s.cancel();
  });

  test('CHG-SHF-05 a new shift starts with blank / safe rule settings', async ({ page }) => {
    const s = new ShiftRulesPage(page);
    await s.openNew();
    await s.goToTab('Late/Early');
    await expect(s.field('Late Tolerance')).toHaveValue('0');
    await expect(s.field('Early Leave Tolerance')).toHaveValue('0');
    await expect(checkbox(page, 'Ignore if manager approved')).not.toBeChecked();
    await s.goToTab('Half/Absent');
    for (const l of ['No-punch outcome', 'Single-punch day outcome', 'Missing check-in outcome', 'Missing check-out outcome']) {
      await expect(s.field(l).locator('option:checked'), l).toHaveText('Warning');
    }
    await s.goToTab('Punch/Geo');
    await expect(checkbox(page, 'Validate GPS')).not.toBeChecked();
    await expect(page.locator('#pd'), 'Prevent duplicate is off for a new shift (2026.11.1)').not.toBeChecked();
    await expect(s.field('Minimum Gap Between Same-Type Punches')).toBeDisabled();
    await s.goToTab('Regularization/Payroll');
    await expect(s.field('Max regularizations / month')).toHaveValue('0');
    await expect(s.field('Correction window (days)')).toHaveValue('0');
    await expect(checkbox(page, 'Reason mandatory')).not.toBeChecked();
    await s.cancel();
  });

  test('CHG-SHF-06 duplicate-punch gap must be 1–60 min; unticking "Prevent duplicate" disables it', async ({ page, ownedShifts }) => {
    const s = new ShiftRulesPage(page);
    const name = `PWATT CHG06 ${RUN_ID}`;
    await s.openNew();
    await s.fill({ name });
    ownedShifts.add(name);
    await s.goToTab('Punch/Geo');
    const gap = s.field('Minimum Gap Between Same-Type Punches');
    await page.locator('#pd').check();   // off by default since 2026.11.1
    await expect(gap).toBeEnabled();
    await s.setValue(gap, '0');
    await s.goToTab('General');
    const text = await s.saveExpectRefusal();
    expect(text).toContain('Set Minimum Gap Between Same-Type Punches to 1 to 60 minutes, or untick Prevent duplicate.');
    await expect(s.tab('Punch/Geo'), 'the form switches to the Punch/Geo tab').toHaveClass(/\bactive\b/);
    await page.locator('#pd').uncheck();
    await expect(gap).toBeDisabled();
    await s.cancel();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — Shift Roster', () => {
  test('CHG-SHF-07 Effective From may be today (min = today), default still tomorrow', async ({ page }) => {
    const roster = new RosterPage(page);
    await roster.open();
    await roster.openAssign();
    const from = roster.control(roster.assignCard, 'Effective From');
    await expect(from).toHaveAttribute('min', today());
    await expect(from).toHaveValue(addDays(today(), 1));
    await roster.assignCard.getByRole('button', { name: 'Cancel' }).click();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — Attendance Report Pack', () => {
  test.describe.configure({ mode: 'parallel' });

  /** From/To currently set in the (closed) filter panel. */
  const range = async pack => [
    await pack.group('From').locator('input[type="date"]').inputValue(),
    await pack.group('To').locator('input[type="date"]').inputValue(),
  ];

  test('CHG-RPT-03 each report opens on its documented default dates', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await expect.poll(() => range(pack), { message: 'Daily Register opens on today' }).toEqual([today(), today()]);
    for (const [code, from] of [['ATT-OT', addDays(today(), -7)], ['ATT-REGULAR', addDays(today(), -7)], ['ATT-DEVICE', today()], ['ATT-LATE', today()]]) {
      await test.step(code, async () => {
        await pack.selectReport(code);
        await expect.poll(() => range(pack), { message: `${code} default range` }).toEqual([from, today()]);
      });
    }
  });

  test('CHG-RPT-03b a typed range is kept when switching report; month title changes only on Apply', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.filter({ from: knownDataRange.from, to: knownDataRange.to });
    await pack.selectReport('ATT-DEVICE');
    await expect.poll(() => range(pack)).toEqual([knownDataRange.from, knownDataRange.to]);

    await pack.selectReport('ATT-MONTHLY');
    const now = new Date(`${today()}T00:00:00Z`);
    const title = page.locator('.main-content').getByText(/Monthly Summary\s*—/).first();
    await expect(title).toContainText(`${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`);
    const other = MONTHS[(now.getUTCMonth() + 11) % 12];
    await expect(async () => {
      await pack.filterLink.click();
      await expect(pack.applyBtn).toBeVisible({ timeout: 2_000 });
    }).toPass();
    await pack.group('Month').locator('select').selectOption({ label: other });
    await expect(title, 'not applied yet').toContainText(MONTHS[now.getUTCMonth()]);
    await pack.applyBtn.click();
    await expect(title).toContainText(other);
  });

  test('CHG-RPT-04 sorting by Worked carries on across pages', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.filter({ from: knownDataRange.from, to: knownDataRange.to });
    const worked = pack.table.locator('thead th').filter({ hasText: /^\s*Worked\s*$/ });
    const col = async () => {
      const heads = (await pack.table.locator('thead th').allInnerTexts()).map(t => t.trim());
      const i = heads.indexOf('Worked');
      return (await pack.rows.locator(`td:nth-child(${i + 1})`).allInnerTexts()).map(minutes);
    };
    await worked.click();
    await worked.click();   // second click = descending
    await expect.poll(async () => (await col())[0], { message: 'sorted descending' }).toBeGreaterThan(0);
    const p1 = await col();
    expect(p1, 'page 1 is in descending order').toEqual([...p1].sort((a, b) => b - a));
    await page.locator('.main-content').getByRole('button', { name: '2', exact: true }).click();
    await expect(page.locator('.main-content')).toContainText(/Showing\s+\d{2,}\s+to/);
    const p2 = await col();
    expect(p2, 'page 2 is in descending order').toEqual([...p2].sort((a, b) => b - a));
    expect(p2[0], 'page 2 continues below page 1').toBeLessThanOrEqual(p1[p1.length - 1]);
  });

  test('CHG-RPT-05 Device Data: Rejected column explains its reasons; no "Not Found" column', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.selectReport('ATT-DEVICE');
    expect(await pack.headers()).not.toContain('Not Found');
    const th = pack.table.locator('thead th').filter({ hasText: /^\s*Rejected/ });
    const text = await th.evaluate(el => [el, ...el.querySelectorAll('*')]
      .map(e => e.getAttribute('data-bs-title') || e.getAttribute('data-bs-original-title') || e.getAttribute('title'))
      .find(Boolean) || '');
    expect(text).toMatch(/did not count towards attendance/i);
  });

  test('CHG-RPT-06 Muster Roll: holiday cells name the holiday on hover', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.selectReport('ATT-MUSTER');
    await pack.filter({ month: data.knownMonth.month, year: data.knownMonth.year });
    const holiday = pack.table.locator('tbody td [title^="Holiday:"], tbody td[title^="Holiday:"]').first();
    test.skip(!(await holiday.count()), `No holiday in ${data.knownMonth.month} ${data.knownMonth.year} — set HRMS_ATT_KNOWN_MONTH to a month with one.`);
    await expect(holiday).toHaveText('H');
  });

  test('CHG-RPT-07 Department filter lists departments as an indented tree', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await expect(async () => {
      await pack.filterLink.click();
      await expect(pack.applyBtn).toBeVisible({ timeout: 2_000 });
    }).toPass();
    const opts = (await pack.group('Department').locator('select option').allInnerTexts()).map(t => t.trim());
    expect(opts[0]).toBe('-- All --');
    expect(opts.some(o => /^-+[^\s-]/.test(o)), `a sub-department is indented with "-": ${opts.join(', ')}`).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — HR request pages', () => {
  test.describe.configure({ mode: 'parallel' });

  test('CHG-REQ-01 Late In / Early Out status filter has Reverted and no Sent Back', async ({ page }) => {
    const req = new LateEarlyRequestsPage(page);
    await req.open();
    const status = page.locator('.main-content select').filter({ has: page.locator('option', { hasText: /^\s*Reverted\s*$/ }) });
    await expect(status.locator('option')).toHaveText(['-- All --', 'Pending', 'Approved', 'Rejected', 'Cancelled', 'Reverted']);
  });

  test('CHG-REQ-03 decided requests can be deleted; pending ones cannot', async ({ page }) => {
    const req = new LateEarlyRequestsPage(page);
    await req.open();
    const rows = req.grid.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    const pending = rows.filter({ has: page.locator('td', { hasText: /^\s*Pending\s*$/ }) });
    await expect(pending.locator('[data-bs-title="Delete request"]')).toHaveCount(0);
    const decided = rows.filter({ has: page.locator('td', { hasText: /^\s*(Approved|Rejected)\s*$/ }) });
    test.skip(!(await decided.count()), 'No decided request on the first page.');
    await expect(decided.first().locator('[data-bs-title="Delete request"]')).toHaveCount(1);
  });

  test('CHG-REQ-06/07 correction form: one time field per type and a hint for each type', async ({ page }) => {
    const reg = new AttendanceRegularizationPage(page);
    await reg.open();
    await reg.openForm();
    const hints = {
      'Missed Check In': /pairs with the later check-out/,
      'Missed Check Out': /Sets the day's last check-out/,
      'Missed Check In and Check Out': /added to the day's punches/,
    };
    for (const [type, hint] of Object.entries(hints)) {
      await test.step(type, async () => {
        await reg.type.selectOption({ label: type });
        await expect(reg.card).toContainText(hint);
      });
    }
    await reg.cancelBtn.click();
  });

  test('CHG-ESS-07 Geofence list has a Location column with "View on map" at the row coordinates', async ({ page }) => {
    const geo = new GeofencePage(page);
    await geo.open();
    const row = geo.gridRows.filter({ has: page.getByRole('link', { name: 'View on map' }) }).first();
    await expect(row).toBeVisible();
    const r = await geo.rowData(await row.locator('td').nth(3).innerText().then(t => t.trim()));
    const link = row.getByRole('link', { name: 'View on map' });
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('href', `https://www.google.com/maps?q=${r.Lat},${r.Long}`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Release 2026.11.1 — Off-Day Work Requests (new page)', () => {
  test('OFD-01 grid, filters and the two-stage required checks (nothing is recorded)', async ({ page }) => {
    const po = new BasePage(page, 'off-day-work-requests');
    const main = page.locator('.main-content');
    const grid = main.locator('table').filter({ has: page.locator('th', { hasText: 'Raised By' }) });
    await po.openAndWaitFor(grid);
    expect((await grid.locator('thead th').allInnerTexts()).map(t => t.trim()).filter(Boolean))
      .toEqual(['Sl.No', 'Employee', 'Date', 'Day', 'Raised On', 'Reason', 'Remark', 'Raised By', 'Status', 'Approval', 'Action']);
    const filters = page.locator('#filterOffcanvas');
    await expect(filters.locator('select').filter({ has: page.locator('option', { hasText: 'Reverted' }) }).locator('option'))
      .toHaveText(['-- All --', 'Pending', 'Approved', 'Rejected', 'Cancelled', 'Reverted']);
    await expect(filters.locator('select').filter({ has: page.locator('option', { hasText: 'Weekly off' }) }).locator('option'))
      .toHaveText(['-- Both --', 'Holiday', 'Weekly off']);

    const card = main.locator('.card').filter({ hasText: /Record a Request/i });
    await expect(async () => {
      await main.getByRole('button', { name: /Add New/ }).click();
      await expect(card).toBeVisible({ timeout: 2_000 });
    }).toPass();
    const group = l => card.locator('div[class*="col"]').filter({ has: page.locator(':scope > label', { hasText: new RegExp(`^\\s*${l}`) }) });
    await expect(group('Date').locator('input[type="date"]')).toHaveValue(today());
    const submit = card.getByRole('button', { name: 'Submit' });
    await submit.click();
    await expect(group('Reason').locator('.validation-message, div.text-danger')).toHaveText('Enter the reason for the request');
    await group('Reason').locator('textarea').fill(`OFD-01 check (${RUN_ID})`);
    await group('Reason').locator('textarea').blur();
    await submit.click();
    await expect(group('Employee').locator('.validation-message, div.text-danger'), 'employee is checked once the rest is valid')
      .toHaveText('Select the employee');
    await card.getByRole('button', { name: 'Cancel' }).click();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — My Workspace (signed-in user)', () => {
  test.describe.configure({ mode: 'parallel' });

  /** Open "Add Request" and return the menu's item names. */
  const addRequestItems = async (page) => {
    const btn = page.locator('.main-content').getByRole('button', { name: /Add Request/ });
    const menu = btn.locator('xpath=..').locator('.dropdown-menu');
    await expect(async () => {
      await btn.click();
      await expect(menu).toBeVisible({ timeout: 2_000 });
    }).toPass();
    return (await menu.locator('a, button').allInnerTexts()).map(t => t.trim()).filter(Boolean);
  };

  test('CHG-REQ-02 Late In / Early Out reason is a dropdown with its two messages', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    const items = await addRequestItems(page);
    await page.locator('.main-content .dropdown-menu').getByText('Late In / Early Out').click();
    const modal = page.locator('.modal.show').filter({ hasText: 'Late In / Early Out Request' });
    await expect(modal).toBeVisible();
    const group = l => modal.locator('div[class*="col"], .mb-3').filter({ has: page.locator('label', { hasText: new RegExp(`^\\s*${l}`) }) }).last();
    const reason = group('Reason').locator('select');
    await expect(reason.locator('option')).toHaveText(['-- Select a reason --', 'Transportation delay', 'Health issue', 'Personal emergency', 'Other']);
    await group('Expected In').locator('input').fill('09:30');
    await group('Expected In').locator('input').blur();
    const popup = page.locator('.swal2-popup');
    const submit = modal.getByRole('button', { name: /Submit/ });
    await submit.click();
    await expect(popup).toContainText('Please select a reason');
    await popup.locator('.swal2-confirm').click();
    await reason.selectOption({ label: 'Other' });
    await expect(group('Other Reason')).toBeVisible();
    await submit.click();
    await expect(popup).toContainText('Please enter the reason');
    await popup.locator('.swal2-confirm').click();
    await modal.getByRole('button', { name: 'Cancel' }).click();
    expect(items).toEqual(expect.arrayContaining(['Correction', 'Late In / Early Out']));
  });

  test('CHG-ESS-02 Device Data opens on 1st of month → today and refuses To before From', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    await ess.goToTab('Device Data');
    const f = page.locator('#essDeviceFilter input[type="date"]');
    await expect(f.nth(0)).toHaveValue(`${today().slice(0, 8)}01`);
    await expect(f.nth(1)).toHaveValue(today());
    await page.locator('.main-content [data-bs-target="#essDeviceFilter"]').click();
    await expect(page.locator('#essDeviceFilter')).toHaveClass(/\bshow\b/);
    test.skip(today().endsWith('-01'), 'Today is the 1st — no earlier date in the month to try.');
    await f.nth(0).fill(today());
    await f.nth(0).blur();
    await f.nth(1).fill(`${today().slice(0, 8)}01`);
    await f.nth(1).blur();
    await page.locator('#essDeviceFilter').getByRole('button', { name: /Apply/ }).click();
    await expect(page.locator('.swal2-popup')).toContainText(/The To date \(.+\) is earlier than the From date \(.+\)\. Swap them, or clear one of the two\./);
  });

  test('CHG-ESS-02b History opens on 1st of month → today (known bug: To = end of month)', async ({ page }) => {
    test.info().annotations.push({ type: 'bug', description: 'BUG-02 in the 6 Nov 2026 change-pack report' });
    const ess = new EssAttendancePage(page);
    await ess.open();
    await ess.goToTab('History');
    const f = page.locator('#essHistoryFilter input[type="date"]');
    await expect(f.nth(0)).toHaveValue(`${today().slice(0, 8)}01`);
    await expect(f.nth(1)).toHaveValue(today());
  });

  test('CHG-ESS-03 Overtime request only offered when today\'s shift can earn overtime', async ({ page }) => {
    const ess = new EssAttendancePage(page);
    await ess.open();
    // The dashboard's Overtime tile is shown only for an OT-eligible shift (the menu is still closed here).
    await expect(ess.todayCard).toBeVisible();
    const eligible = (await page.locator('.main-content').getByText('Overtime', { exact: true }).filter({ visible: true }).count()) > 0;
    const items = await addRequestItems(page);
    if (eligible) expect(items).toContain('Overtime');
    else expect(items).not.toContain('Overtime');
  });

  test('CHG-ESS-01 Team Calendar opens on All Members with the status legend', async ({ page }) => {
    const po = new BasePage(page, 'ess/team-calendar');
    const main = page.locator('.main-content');
    await po.openAndWaitFor(main.getByText('Team Calendar', { exact: true }).first());
    await expect(main).toContainText(/All Members \(\d+\)/);
    for (const s of ['Present', 'Absent', 'Half Day', 'Leave', 'Holiday', 'Weekly Off', 'LOP', 'No Shift Assigned']) {
      await expect(main.getByText(s, { exact: true }).first(), s).toBeVisible();
    }
  });

  test('CHG-ESS-05 Form 12B offers only the current and previous financial year', async ({ page }) => {
    const po = new BasePage(page, 'ess/previous-employer');
    const fy = page.locator('.main-content select').first();
    await po.openAndWaitFor(fy);
    const [y, m] = today().split('-').map(Number);
    const start = m >= 4 ? y : y - 1;
    await expect(fy.locator('option')).toHaveText([`${start}-${start + 1}`, `${start - 1}-${start}`]);
  });

  test('CHG-REQ-10 adding a work location submits with "Submit" (not "Submit for approval")', async ({ page }) => {
    const po = new BasePage(page, 'ess/locations');
    const add = page.locator('.main-content').getByRole('button', { name: /Add Location/ });
    await po.openAndWaitFor(add);
    await add.click();
    const card = page.locator('.main-content .card').filter({ hasText: /Add A Work Location/i });
    await expect(card.getByRole('button', { name: 'Submit', exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: /Submit for approval/i })).toHaveCount(0);
    await card.getByRole('button', { name: 'Cancel' }).click();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('Change pack — menu and reminders', () => {
  test.describe.configure({ mode: 'parallel' });

  test('CHG-ESS-06 / OTH-01 "My Approvals" is gone from Core HR › Approvals; no raw "&amp;" codes in the menu', async ({ page }) => {
    const po = new BasePage(page, 'home');
    await po.openAndWaitFor(page.locator('a', { hasText: 'Core HR' }).first());
    const sub = await page.evaluate(() => {
      const core = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Core HR')?.closest('li');
      const appr = core && [...core.querySelectorAll('a')].find(a => a.textContent.trim() === 'Approvals')?.closest('li');
      return appr ? [...appr.querySelectorAll('ul a')].map(a => a.textContent.trim()) : null;
    });
    expect(sub, 'Core HR › Approvals submenu').not.toBeNull();
    expect(sub).toContain('Approval Config');
    expect(sub).not.toContain('My Approvals');
    const menuText = await page.evaluate(() => [...document.querySelectorAll('a, [title], [data-bs-title]')]
      .map(e => `${e.textContent} ${e.getAttribute('title') || ''} ${e.getAttribute('data-bs-title') || ''}`).join('\n'));
    expect(menuText).not.toMatch(/&(amp|raquo|ldquo|rdquo|quot);/);
  });

  test('CHG-NTF-03 HR Reminders no longer offers "Joiner not started"', async ({ page }) => {
    const po = new BasePage(page, 'hrms/reminder-rules');
    const main = page.locator('.main-content');
    await po.openAndWaitFor(main.getByText('Reminder Rules').first());
    const events = main.locator('select').filter({ has: page.locator('option', { hasText: 'All events' }) });
    await expect(events.locator('option').first()).toHaveText('All events');
    await expect(events.locator('option', { hasText: /Joiner not started/i })).toHaveCount(0);
  });
});

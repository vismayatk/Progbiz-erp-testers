'use strict';

/**
 * Reports › Attendance Report Pack — every report besides the Daily Register (covered in
 * attendance_reports.spec.js): columns, legend, punch sources, and cross-report consistency (Monthly Summary ↔ Muster Roll,
 * Absenteeism % formula). Month reports read the known month of the default employee.
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { ReportPackPage } = require('../../pages/attendance/ReportPackPage');

const { employee, knownMonth } = data;

const RANGE_REPORTS = [
  { code: 'ATT-LATE', headers: ['Date', 'Employee', 'Shift', 'Checked In', 'Checked Out', 'Late Login', 'Early Logout', 'Penalty', 'Request'] },
  { code: 'ATT-OT', headers: ['Date', 'Employee', 'Shift', 'OT', 'Eligible', 'Payout', 'Status', 'Exported'] },
  { code: 'ATT-REGULAR', headers: ['Date', 'Employee', 'Type', 'Req In', 'Req Out', 'Raised On', 'Status', 'Reason'] },   // Raised On added in 2026.11.1
  { code: 'ATT-DEVICE', headers: ['Punch Time', 'Sync Time', 'Employee', 'Source', 'Device', 'Type', 'Processed', 'Rejected', 'Location', 'Latitude', 'Longitude', 'Selfie'] },
];
const MONTH_REPORTS = [
  { code: 'ATT-MONTHLY', leaveAfter: 'Absent', headers: ['Employee', 'Present', 'Absent', 'Half', 'LOP', 'Approved OT', 'Late Marks', 'Early Exits'] },
  { code: 'ATT-ABSENTEEISM', headers: ['Dept', 'Employees', 'Present', 'Absent', 'LOP', 'Absent %'] },
];

test.describe('Attendance Report Pack — report columns', () => {
  test.describe.configure({ mode: 'parallel' });

  for (const r of RANGE_REPORTS) {
    test(`RPK-01 ${r.code} shows its documented columns`, async ({ page }) => {
      const pack = new ReportPackPage(page);
      await pack.open();
      await pack.selectReport(r.code);
      expect(await pack.headers()).toEqual(r.headers);
    });
  }

  for (const r of MONTH_REPORTS) {
    test(`RPK-02 ${r.code} shows its documented columns for a month with data`, async ({ page }) => {
      const pack = new ReportPackPage(page);
      await pack.open();
      await pack.selectReport(r.code);
      await pack.filter({ employee: employee.label, month: knownMonth.month, year: knownMonth.year });
      const heads = await pack.headers();
      if (r.leaveAfter) {
        // Monthly Summary adds one column per leave type used in the month (e.g. "Casual Leave")
        // and "Work From Home" between Absent and Half (observed 6 and 14 Nov 2026), so check the fixed columns around them.
        const i = heads.indexOf(r.leaveAfter);
        expect(heads.slice(0, i + 1), 'fixed leading columns').toEqual(r.headers.slice(0, r.headers.indexOf(r.leaveAfter) + 1));
        const tail = r.headers.slice(r.headers.indexOf(r.leaveAfter) + 1);
        expect(heads.slice(-tail.length), 'fixed trailing columns').toEqual(tail);
        for (const extra of heads.slice(i + 1, heads.length - tail.length)) expect(extra, 'only leave-type / WFH columns in between').toMatch(/Leave$|^Work From Home$/);
      } else {
        expect(heads).toEqual(r.headers);
      }
    });
  }

  test('RPK-03 Muster Roll has one column per day and a documented legend', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.selectReport('ATT-MUSTER');
    await pack.filter({ employee: employee.label, month: knownMonth.month, year: knownMonth.year });
    const days = Array.from({ length: knownMonth.days }, (_, i) => String(i + 1));
    expect(await pack.headers()).toEqual(['Employee', ...days]);
    // Fixed codes always appear in this order; the month's leave codes (e.g. "CL Casual Leave")
    // are listed after "NE Not Employed" and before "- No record" (observed 6 Nov 2026).
    await expect(pack.legend).toContainText(
      'P Present A Absent HD Half Day H Holiday UH Unpaid Holiday W Weekly Off LP Loss of Pay NS No Shift Assigned NE Not Employed',
    );
    await expect(pack.legend).toContainText('- No record');
  });

  test('RPK-04 Device Data offers the documented punch sources', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.selectReport('ATT-DEVICE');
    await pack.filterLink.click();
    expect(await pack.punchSourceOptions()).toEqual(['-- All --', 'Biometric Device', 'Mobile App', 'Screen Tracker']);
  });
});

test.describe('Attendance Report Pack — data', () => {
  test.describe.configure({ mode: 'parallel' });

  test('RPK-07 Monthly Summary agrees with the Muster Roll (A, P + ½·HD, HD) for the same employee and month', async ({ page }) => {
    const pack = new ReportPackPage(page);
    await pack.open();
    const f = { employee: employee.label, month: knownMonth.month, year: knownMonth.year };

    await pack.selectReport('ATT-MUSTER');
    await pack.filter(f);
    const [muster] = (await pack.rowObjects()).filter(r => r.Employee === employee.label);
    const codes = Object.entries(muster).filter(([k]) => /^\d+$/.test(k)).map(([, v]) => v);
    const count = c => codes.filter(v => v === c).length;

    await pack.selectReport('ATT-MONTHLY');
    await pack.filter(f);
    const [summary] = (await pack.rowObjects()).filter(r => r.Employee === employee.label);

    expect(Number(summary.Absent), 'Absent = number of A days').toBe(count('A'));
    // Observed 2 Nov 2026: Present 4.5 for P×4 + HD×1 — a half day counts 0.5 towards Present.
    expect(Number(summary.Present), 'Present = P days + ½ × HD days').toBe(count('P') + 0.5 * count('HD'));
    expect(Number(summary.Half), 'Half = number of HD days').toBe(count('HD'));
  });

  test('RPK-08 Absenteeism % = Absent ÷ (Present + Absent) × 100 on every row', async ({ page }) => {
    test.info().annotations.push({ type: 'assumption', description: 'Formula matched the observed row (11 present, 2 absent, 0 LOP → 15.38%); LOP weighting not confirmed.' });
    const pack = new ReportPackPage(page);
    await pack.open();
    await pack.selectReport('ATT-ABSENTEEISM');
    await pack.filter({ month: knownMonth.month, year: knownMonth.year });
    const rows = await pack.rowObjects();
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const present = Number(r.Present);
      const absent = Number(r.Absent);
      const expected = present + absent === 0 ? 0 : (absent / (present + absent)) * 100;
      expect(Number(r['Absent %'].replace('%', '')), `${r.Dept}`).toBeCloseTo(expected, 2);
    }
  });
});

'use strict';

/**
 * Attendance › Shifts & Rules — create, read back, edit, delete, list filters and validation.
 * Created shifts are named "PWATT <KEY> <RUN_ID>" and deleted in teardown (ownedShifts).
 * Validation cases never save (each is refused), and leave the form through "Discard Changes".
 */
const { test, expect } = require('../../fixtures/attendanceFixtures');
const { ShiftRulesPage } = require('../../pages/attendance/ShiftRulesPage');
const S = require('../../data/shiftData');

test.describe('Shifts & Rules — lifecycle', () => {
  test.describe.configure({ mode: 'parallel' });

  test('SHF-01 a Standard shift with rules on several tabs is saved, listed and read back exactly', async ({ page, ownedShifts }) => {
    const spec = S.standardFull('SHF-01');
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.fill(spec);
    ownedShifts.add(spec.name);
    await shifts.saveExpectSuccess();

    await shifts.showAll();
    expect(await shifts.rowData(spec.name)).toMatchObject({ 'Shift Name': spec.name, ...spec.list });

    await test.step('Reopen: every tab shows the saved values', async () => {
      await shifts.openEdit(spec.name);
      await expect(shifts.field('Type').locator('option:checked')).toHaveText('Standard');
      await expect(shifts.field('Start Time')).toHaveValue('08:30');
      await expect(shifts.field('End Time')).toHaveValue('17:30');
      for (const [label, [h, m]] of Object.entries(spec.durations)) {
        expect(await shifts.durationOf(label), label).toBe(`${h}:${String(m).padStart(2, '0')}`);
      }
      await expect(shifts.field('Break Deduction').locator('option:checked')).toHaveText('Fixed');

      await shifts.goToTab('Late/Early');
      for (const [label, v] of Object.entries(spec.lateEarly)) await expect(shifts.field(label), label).toHaveValue(String(v));

      await shifts.goToTab('Overtime');
      await expect(shifts.otEligibleChk).toBeChecked();
      await expect(shifts.field('Overtime After')).toHaveValue('30');
      await expect(shifts.field('Minimum OT Block')).toHaveValue('15');
      expect(await shifts.durationOf('Daily OT Limit')).toBe('4:00');
      await expect(shifts.field('Rounding interval').locator('option:checked')).toHaveText('15 Minutes');

      await shifts.goToTab('Working Days');
      await expect(page.locator('#wd1')).toBeChecked();       // Mon
      await expect(page.locator('#wd6')).not.toBeChecked();   // Sat (default is ticked — we unticked it)
      await expect(page.locator('#wd0')).not.toBeChecked();   // Sun
      await shifts.cancel();
    });
  });

  test('SHF-02 a Flexible (windowed) shift keeps its window and core hours', async ({ page, ownedShifts }) => {
    const spec = S.flexibleWindowed('SHF-02');
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.fill(spec);
    ownedShifts.add(spec.name);
    await shifts.saveExpectSuccess();

    await shifts.showAll();
    expect(await shifts.rowData(spec.name)).toMatchObject(spec.list);
    await shifts.openEdit(spec.name);
    await expect(shifts.field('Flexible Mode').locator('option:checked')).toHaveText('Windowed');
    for (const [label, v] of Object.entries(spec.times)) await expect(shifts.field(label), label).toHaveValue(v);
    await shifts.cancel();
  });

  test('SHF-03 a cross-midnight shift needs Night and is listed as a night shift', async ({ page, ownedShifts }) => {
    const spec = S.nightShift('SHF-03');
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.fill(spec);
    ownedShifts.add(spec.name);
    await shifts.saveExpectSuccess();
    await shifts.showAll();
    expect(await shifts.rowData(spec.name)).toMatchObject(spec.list);
  });

  test('SHF-04 editing the name and a rule persists, and the edit page explains versioning', async ({ page, ownedShifts }) => {
    const original = S.shiftName('SHF-04');
    const renamed = `${original} v2`;
    ownedShifts.add(original).add(renamed);
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.fill({ name: original });
    await shifts.saveExpectSuccess();

    await shifts.openEdit(original);
    await expect(shifts.versionNote).toBeVisible();
    await shifts.setText('Shift Name', renamed);
    await shifts.goToTab('Late/Early');
    await shifts.setText('Entry Grace Time', 7);
    await shifts.saveExpectSuccess();

    await shifts.openEdit(renamed);
    await shifts.goToTab('Late/Early');
    await expect(shifts.field('Entry Grace Time')).toHaveValue('7');
    await shifts.cancel();
    await shifts.showAll();
    await expect(shifts.row(original)).toHaveCount(0);
  });

  test('SHF-05 an unassigned shift can be deleted after confirmation', async ({ page, ownedShifts }) => {
    const name = S.shiftName('SHF-05');
    ownedShifts.add(name);   // safety net if the delete below fails
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.fill({ name });
    await shifts.saveExpectSuccess();
    await shifts.showAll();
    await shifts.row(name).locator('[data-bs-title="Delete"]').click();
    await expect(shifts.popup).toContainText(`Delete '${name}' (09:00 AM - 06:00 PM)? It is not assigned to anyone`);
    await shifts.popup.getByRole('button', { name: 'Yes, delete it' }).click();
    await expect(shifts.row(name)).toHaveCount(0);
  });

  test('SHF-06 a shift on the roster cannot be deleted', async ({ page }) => {
    const shifts = new ShiftRulesPage(page);
    await shifts.open();
    await shifts.showAll();
    const row = shifts.row(S.roster.protectedShift);
    await expect(row.locator('[data-bs-title="Used on the roster — cannot be deleted"]')).toHaveCount(1);
    await expect(row.locator('[data-bs-title="Delete"]')).toHaveCount(0);
  });
});

test.describe('Shifts & Rules — form behaviour and validation', () => {
  test.describe.configure({ mode: 'parallel' });

  for (const c of S.invalidCases) {
    test(`${c.id} refuses ${c.title}`, async ({ page }) => {
      const shifts = new ShiftRulesPage(page);
      await shifts.openNew();
      await shifts.fill(c.spec);
      const text = await shifts.saveExpectRefusal();
      if (c.popup) expect(text).toContain(c.popup);
      if (c.field) await expect(shifts.fieldError(c.field)).toHaveText(c.fieldText);
      await shifts.cancel('Discard Changes');
    });
  }

  test('SHF-07 the late-arrival explanation follows grace and tolerance', async ({ page }) => {
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.goToTab('Late/Early');
    await expect(shifts.lateExplainer).toHaveText(S.lateExplainer.zero);
    await shifts.setText('Entry Grace Time', 10);
    await shifts.setText('Late Tolerance', 5);
    await expect(shifts.lateExplainer).toHaveText(S.lateExplainer.grace10tol5);
    await shifts.cancel('Discard Changes');
  });

  test('SHF-08 leaving with unsaved changes asks first, and Discard saves nothing', async ({ page }) => {
    const name = S.shiftName('SHF-08');
    const shifts = new ShiftRulesPage(page);
    await shifts.openNew();
    await shifts.setText('Shift Name', name);

    await shifts.cancel('Continue Editing');
    await expect(page).toHaveURL(/\/shift$/);
    await expect(shifts.field('Shift Name'), 'Continue Editing keeps the form').toHaveValue(name);

    await shifts.cancel('Discard Changes');
    await expect(page).toHaveURL(/\/shifts$/);
    await shifts.showAll();
    await expect(shifts.row(name)).toHaveCount(0);
  });

  test('SHF-09 list filters: Flexible type and night-only', async ({ page }) => {
    const shifts = new ShiftRulesPage(page);
    await shifts.open();
    await shifts.showAll();

    await shifts.filter({ type: 'Flexible' });
    await expect.poll(async () => {
      const types = await shifts.columnValues('Type');
      return types.length > 0 && types.every(t => t === 'Flexible');
    }, { message: 'only Flexible shifts are listed' }).toBe(true);

    await shifts.filter({ type: '-- All Types --', night: 'Night shifts only' });
    await expect.poll(async () => {
      const night = await shifts.columnValues('Night');
      return night.length > 0 && night.every(n => n === 'Yes');
    }, { message: 'only night shifts are listed' }).toBe(true);
  });
});

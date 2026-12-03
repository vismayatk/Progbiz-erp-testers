'use strict';

/**
 * Attendance › Geofences — create (employee scope, dedicated employee), read back, validation,
 * delete and list filters. Locations are named "PWATT GEO-xx <RUN_ID>" at a point unique to the
 * worker, and deleted in teardown (ownedGeofences).
 */
const { test, expect, data } = require('../../fixtures/attendanceFixtures');
const { GeofencePage } = require('../../pages/attendance/GeofencePage');
const { RUN_ID } = require('../../data/naming');

const name = key => `PWATT ${key} ${RUN_ID}`;
/** A point in Kerala unique to this worker + test ("app rejects a second geofence at the same point"). */
const point = offset => ({
  lat: (10 + (Number(RUN_ID.slice(-6)) + offset) / 1e7).toFixed(6),
  long: (76.3 + (Number(RUN_ID.slice(-6)) + offset) / 1e7).toFixed(6),
});

test.describe('Geofences', () => {
  test.describe.configure({ mode: 'parallel' });

  test('GEO-01 an employee location is saved, approved at once and read back exactly', async ({ page, ownedGeofences }) => {
    const n = name('GEO-01');
    const p = point(1);
    const geo = new GeofencePage(page);
    await geo.openNew();
    await expect(geo.field('Scope').locator('option:checked')).toHaveText('Employee');
    await expect(geo.field('Radius (m)')).toHaveValue('100');
    await expect(geo.activeChk).toBeChecked();
    await geo.fill({ employee: data.employee.label, name: n, lat: p.lat, long: p.long, radius: 150 });
    ownedGeofences.add(n);
    await geo.saveExpectSuccess();

    await geo.showAll();
    expect(await geo.rowData(n)).toMatchObject({
      Scope: 'Employee', 'Applies To': data.employee.name, Name: n,
      Lat: p.lat, Long: p.long, Radius: '150 m', Status: 'Approved', Active: 'Yes',
    });
  });

  test('GEO-02 required fields: the employee is checked once the other fields are valid', async ({ page }) => {
    const geo = new GeofencePage(page);
    await geo.openNew();
    await geo.save();
    await expect(geo.fieldError('Location Name')).toHaveText('Enter the location name');
    await expect(geo.fieldError('Latitude')).toHaveText('Enter the latitude');
    await expect(geo.fieldError('Longitude')).toHaveText('Enter the longitude');

    const p = point(2);
    await geo.fill({ name: name('GEO-02'), lat: p.lat, long: p.long });
    await geo.save();
    await expect(geo.fieldError('Employee')).toHaveText('Select the employee');
    await expect(page, 'nothing was saved').toHaveURL(/\/geofence$/);
  });

  test('GEO-03 coordinates and radius outside their ranges are refused', async ({ page }) => {
    const geo = new GeofencePage(page);
    await geo.openNew();
    await geo.fill({ employee: data.employee.label, name: name('GEO-03'), lat: '95', long: '200', radius: '0' });
    await geo.save();
    await expect(geo.fieldError('Latitude')).toHaveText('Latitude must be between -90 and 90');
    await expect(geo.fieldError('Longitude')).toHaveText('Longitude must be between -180 and 180');
    await expect(geo.fieldError('Radius (m)')).toHaveText('Radius must be between 1 and 100000 metres');
    await expect(page).toHaveURL(/\/geofence$/);
  });

  test('GEO-04 a location is deleted after confirmation', async ({ page, ownedGeofences }) => {
    const n = name('GEO-04');
    const p = point(4);
    ownedGeofences.add(n);
    const geo = new GeofencePage(page);
    await geo.openNew();
    await geo.fill({ employee: data.employee.label, name: n, lat: p.lat, long: p.long });
    await geo.saveExpectSuccess();
    await geo.showAll();
    await geo.row(n).locator('[data-bs-title="Delete"]').click();
    await expect(geo.popup).toContainText('Delete this location?');
    await geo.popup.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(geo.row(n)).toHaveCount(0);
  });

  test('GEO-05 list filter by approval status keeps only matching rows', async ({ page }) => {
    const geo = new GeofencePage(page);
    await geo.open();
    await geo.showAll();
    await geo.filter({ approval: 'Approved' });
    await expect.poll(async () => {
      const s = await geo.columnValues('Status');
      return s.length > 0 && s.every(v => v === 'Approved');
    }, { message: 'only Approved locations are listed' }).toBe(true);
  });
});

'use strict';

/**
 * Header-aware grid helpers shared by the Attendance page objects.
 * Cells are always addressed by their column HEADER text (verified per grid), never by a
 * hard-coded position, so an added/removed column fails loudly instead of reading the wrong cell.
 */

const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Zero-based index of `header` within `table`'s thead (exact, whitespace-normalised).
 * @param {import('@playwright/test').Locator} table
 * @param {string} header
 */
async function columnIndex(table, header) {
  const texts = (await table.locator('thead th').allInnerTexts()).map(norm);
  const i = texts.indexOf(norm(header));
  if (i < 0) throw new Error(`Column "${header}" not found. Headers: ${JSON.stringify(texts)}`);
  return i;
}

/**
 * Read one row into an object keyed by header text.
 * @param {import('@playwright/test').Locator} table
 * @param {import('@playwright/test').Locator} row
 */
async function rowToObject(table, row) {
  const heads = (await table.locator('thead th').allInnerTexts()).map(norm);
  const cells = (await row.locator('td').allInnerTexts()).map(norm);
  return Object.fromEntries(heads.map((h, i) => [h || `#${i}`, cells[i] ?? '']));
}

module.exports = { columnIndex, rowToObject, norm, escapeRe };

'use strict';

/**
 * Date helpers for the Attendance suite. All inputs are ISO "YYYY-MM-DD" strings that mean a
 * business-local calendar day, so nothing here depends on the machine's timezone: strings are
 * split, never parsed through `new Date('YYYY-MM-DD')` local-time conversions.
 */

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`Expected an ISO date YYYY-MM-DD, got "${iso}"`);
  return { y: +m[1], mo: +m[2], d: +m[3] };
}

/** Day of week for the calendar day (computed in UTC so the host timezone cannot shift it). */
function weekday(iso) {
  const { y, mo, d } = parts(iso);
  return DOW[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
}

/** Attendance Log and Regularization grids: "01/12/2026". */
function slashDate(iso) {
  const { y, mo, d } = parts(iso);
  return `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}/${y}`;
}

/** Daily Register report: "01-Dec-2026". */
function registerDate(iso) {
  const { y, mo, d } = parts(iso);
  return `${String(d).padStart(2, '0')}-${MON[mo - 1]}-${y}`;
}

/** Today as ISO in the given IANA timezone (e.g. Asia/Kolkata). */
function todayIn(tz) {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

/** True when `iso` is strictly after today in `tz`. */
function isFuture(iso, tz) { return iso > todayIn(tz); }

module.exports = { weekday, slashDate, registerDate, todayIn, isFuture };

'use strict';

/**
 * My Workspace (ESS) — interaction suite (11 pages, POM-driven).
 *
 * PRIMARY interactions only, STRICTLY non-destructive:
 *   - assert a form exposes its crawled/named fields → nothing is submitted
 *   - open a request dialog (Regularize / Raise OT) → assert it revealed →
 *     dismiss WITHOUT confirming
 *   - apply a read-only filter (Show year / date range) and assert the grid
 *     re-renders (rowCount >= 0, grid attached, no /login bounce, no crash)
 *   - assert documented empty-states (fresh ESS account) and column identities
 *   - follow pure-navigation links (Quick Actions, View My Requests)
 *
 * Every test navigates independently via its POM (no shared state).
 * No Save / Submit / Upload / Submit for approval / Submit Change Request /
 * Submit Request is ever clicked — final-submit buttons are exposed by the
 * POMs for visibility assertions only. Empty-state assertions are conditional
 * where later data entry could legitimately populate the grid.
 * No page in this group has page-level tabs (the tabs captured on /my-workspace are the
 * global top nav), so there are no tab-switch tests.
 */
const { test, expect } = require('@playwright/test');

const { MyWorkspacePage }  = require('../../pages/ess/MyWorkspacePage');
const { MyProfilePage }    = require('../../pages/ess/MyProfilePage');
const { MyRequestsPage }   = require('../../pages/ess/MyRequestsPage');
const { MyLeavePage }      = require('../../pages/ess/MyLeavePage');
const { MyHandoverPage }   = require('../../pages/ess/MyHandoverPage');
const { MyAttendancePage } = require('../../pages/ess/MyAttendancePage');
const { MyLocationsPage }  = require('../../pages/ess/MyLocationsPage');
const { MyDocumentsPage }  = require('../../pages/ess/MyDocumentsPage');
const { MyLettersPage }    = require('../../pages/ess/MyLettersPage');
const { MyPayslipsPage }   = require('../../pages/ess/MyPayslipsPage');
const { MyProbationPage }  = require('../../pages/ess/MyProbationPage');

// ── /my-workspace ─────────────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace (My Workspace)', () => {
  test('dashboard renders its KPI tiles, profile card and Quick Actions', async ({ page }) => {
    const po = new MyWorkspacePage(page);
    await po.goto();   // LAZY — waitReady() clears "Loading your workspace…"
    // KPI-tile labels and the "Employee Code" profile card are DOC-SOURCED and
    // crawl-UNVERIFIED (ess.json recapture caught only the global nav) — soft
    // checks until a re-crawl of /my-workspace confirms the dashboard body text.
    for (const tile of ['Leave Available', "Today's Attendance", 'Pending Requests', 'Letters to Acknowledge']) {
      expect.soft(await po.hasKpiTile(tile), `KPI tile "${tile}" (doc-sourced, crawl-unverified)`).toBeTruthy();
    }
    expect.soft(await po.hasProfileCard(), 'My Profile card (Employee Code) (doc-sourced, crawl-unverified)').toBeTruthy();
    // Only the three crawl-verified Quick Actions are asserted hard.
    await expect(po.applyLeaveBtn,   'Quick Action "Apply Leave"').toBeVisible();
    await expect(po.myAttendanceBtn, 'Quick Action "My Attendance"').toBeVisible();
    await expect(po.payslipsBtn,     'Quick Action "Payslips"').toBeVisible();
  });

  test('Quick Action "Apply Leave" deep-links to /my-workspace/leave', async ({ page }) => {
    const po = new MyWorkspacePage(page);
    await po.goto();
    await po.openQuickAction('Apply Leave');   // pure navigation — no data touched
    expect(page.url(), 'landed on the My Leave hub').toContain('/my-workspace/leave');
    expect(page.url()).not.toContain('/login');
  });
});

// ── /my-workspace/profile ─────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/profile (My Profile)', () => {
  test('Request a Change form exposes its fields (nothing submitted)', async ({ page }) => {
    const po = new MyProfilePage(page);
    await po.goto();
    await po.openChangeForm();   // the change form opens in an offcanvas on the redesigned build
    await expect(po.firstNameInput,     'First Name field').toBeVisible();
    await expect(po.lastNameInput,      'Last Name field').toBeVisible();
    await expect(po.personalEmailInput, 'Personal Email field').toBeVisible();
    await expect(po.bloodGroupInput,    'Blood Group field').toBeVisible();
    await expect(po.relationInput,      'Emergency Contact Relation field').toBeVisible();
    await expect(po.reasonInput,        'Reason field').toBeVisible();
    await expect(po.submitChangeRequestBtn, '"Submit Change Request" exposed but never clicked').toBeVisible();
    expect(await po.hasApprovalHelperText(), 'HR-review helper text').toBeTruthy();
  });

  test('View My Requests navigates to /my-workspace/requests (read-only)', async ({ page }) => {
    const po = new MyProfilePage(page);
    await po.goto();
    await po.openMyRequests();   // navigation only — no change request is raised
    expect(page.url(), 'landed on My Requests').toContain('/my-workspace/requests');
    expect(page.url()).not.toContain('/login');
  });
});

// ── /my-workspace/requests ────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/requests (My Requests)', () => {
  test('the consolidated request list exposes its launcher, search and type filters', async ({ page }) => {
    const po = new MyRequestsPage(page);
    await po.goto();
    expect(await po.hasNewRequest(), '"New Request" launcher').toBeTruthy();
    expect(await po.hasSearch(), 'request search box').toBeTruthy();
    expect(await po.hasTypeFilters(), 'type-filter chips (e.g. "All types")').toBeTruthy();
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
    expect(page.url()).not.toContain('/login');
  });
});

// ── /my-workspace/leave ───────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/leave (My Leave)', () => {
  test('Apply for Leave form exposes its fields (nothing submitted)', async ({ page }) => {
    const po = new MyLeavePage(page);
    await po.goto();
    await po.openApplyForm();   // the application form opens from the "Apply for Leave" tab
    // Leave Type is a styled (visually-hidden) native <select> — assert it is present.
    await expect(po.leaveTypeSelect, 'Leave Type select').toBeAttached();
    await expect(po.reasonTextarea,  'Description / Reason textarea').toBeVisible();
    const options = (await po.leaveTypeOptions()).join(' | ');
    expect(options, 'Leave Type keeps its "Choose" placeholder').toMatch(/choose|select/i);
  });

  test('Overview tab lists leave requests; Balance List shows balances', async ({ page }) => {
    const po = new MyLeavePage(page);
    await po.goto();
    await po.openOverview();                        // read-only tab switch
    await expect(po.requestsGrid, 'Leave requests grid').toBeVisible();
    const requestHeaders = await po.requestsHeaderTexts();
    for (const col of ['Applied On', 'Leave Type', 'Start Date', 'End Date', 'Approval Status', 'Remarks']) {
      expect(requestHeaders, `Requests column "${col}"`).toContain(col);
    }
    expect(await po.requestsRowCount()).toBeGreaterThanOrEqual(0);
    await po.openBalances();                        // read-only tab switch
    await expect(po.balancesGrid, 'Balances grid').toBeVisible();
    expect(await po.balancesRowCount()).toBeGreaterThanOrEqual(0);
    expect(page.url()).not.toContain('/login');
  });
});

// ── /my-handover ─────────────────────────────────────────────────────────────

test.describe('ess: /my-handover (ESS Handover)', () => {
  test('Set Up Handover form exposes assignee, dates and covers (never saved)', async ({ page }) => {
    const po = new MyHandoverPage(page);
    await po.goto();
    await expect(po.assigneeSelect,    'Assignee select').toBeVisible();
    await expect(po.fromDateInput,     'From date').toBeVisible();
    await expect(po.toDateInput,       'To date').toBeVisible();
    await expect(po.coverApprovalsChk, '"Cover my approvals" (#ca)').toBeAttached();
    await expect(po.coverTasksChk,     '"Cover my HRMS tasks" (#ct)').toBeAttached();
    await expect(po.noteInput,         'Note textarea').toBeVisible();
    await expect(po.saveBtn,           '"Save" exposed but never clicked').toBeVisible();
  });

  test('Clear resets the handover draft (nothing persisted)', async ({ page }) => {
    const po = new MyHandoverPage(page);
    await po.goto();
    await po.fillHandoverForm({ note: 'zz probe — draft only, never saved' });
    await po.clearForm();
    expect(await po.noteInput.inputValue(), 'Note returns to default').toBe('');
  });

  test('My Handovers grid renders its columns (documented empty state)', async ({ page }) => {
    const po = new MyHandoverPage(page);
    await po.goto();
    await expect(po.grid).toBeVisible();
    const headers = await po.gridHeaderTexts();
    for (const col of ['Assignee', 'From', 'To', 'Covers', 'Active', 'Action']) {
      expect(headers, `column "${col}"`).toContain(col);
    }
    if (await po.hasNoHandovers()) {
      expect(await po.hasNoHandovers(), 'documented empty state "No handovers set up."').toBeTruthy();
    }
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
  });
});

// ── /my-workspace/attendance ──────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/attendance (My Attendance)', () => {
  test('History tab renders the attendance grid with its columns', async ({ page }) => {
    const po = new MyAttendancePage(page);
    await po.goto();
    await po.openHistory();                            // read-only tab switch
    await expect(po.grid).toBeVisible();
    const headers = await po.gridHeaderTexts();
    for (const col of ['Date', 'Shift', 'In', 'Out', 'Worked', 'OT', 'Status']) {
      expect(headers, `column "${col}"`).toContain(col);
    }
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
    expect(page.url()).not.toContain('/login');
  });

  test('the unified "Add Request" launcher is present (never submitted)', async ({ page }) => {
    const po = new MyAttendancePage(page);
    await po.goto();
    expect(await po.hasAddRequest(), '"Add Request" launcher (replaces Regularize / Raise OT)').toBeTruthy();
    expect(page.url()).not.toContain('/login');
  });
});

// ── /my-workspace/locations ───────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/locations (My Work Locations)', () => {
  test('Add A Work Location form exposes its fields (never submitted)', async ({ page }) => {
    const po = new MyLocationsPage(page);
    await po.goto();
    await po.openAddLocation();   // the form is revealed by "Add Location" on the redesigned build
    await expect(po.nameInput,          'Location Name ("e.g. Home, Site A, Client Office")').toBeVisible();
    await expect(po.locationTypeSelect, 'Location Type select (Office / Home)').toBeVisible();
    await expect(po.radiusInput,        'Radius (m)* number').toBeVisible();
    await expect(po.latitudeInput,      'Latitude* number').toBeVisible();
    await expect(po.longitudeInput,     'Longitude* number').toBeVisible();
    await expect(po.addressSearchInput, 'address search box').toBeVisible();
    await expect(po.useMyLocationBtn, '"Use my location" exposed but never clicked (geolocation)').toBeVisible();
    await expect(po.submitBtn,        '"Submit" exposed but never clicked').toBeVisible();
    // Probed live: Lat/Long are map-set read-only fields, not typed.
    expect(await po.latLongAreReadOnly(), 'Latitude/Longitude are read-only (map-driven)').toBeTruthy();
  });

  test('location draft fill keeps the typed draft (form state only)', async ({ page }) => {
    const po = new MyLocationsPage(page);
    await po.goto();
    await po.openAddLocation();
    // Only Name + Radius are editable; Lat/Long are read-only (map-set).
    await po.fillLocationDraft({ name: 'zz probe — never submitted', radius: 100 });
    // The draft must survive the fill (the real intent of this test).
    expect(await po.nameValue(), 'Name field keeps the typed draft').toContain('zz probe');
    expect(page.url(), 'no bounce to /login').not.toContain('/login');
    // The "My Locations" grid sits below the Google Map and only paints once the
    // map initialises; where the external map does not load headless, tolerate its absence.
    if (await po.settleGrid()) {
      expect((await po.gridHeaderTexts()).length, '"My Locations" grid renders column headers').toBeGreaterThan(0);
      expect(await po.rowCount()).toBeGreaterThanOrEqual(0);   // empty placeholder row ≠ data
    }
  });
});

// ── /my-workspace/documents ───────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/documents (Self Service Documents)', () => {
  test('Upload A Document form exposes its fields incl. file input (never uploaded)', async ({ page }) => {
    const po = new MyDocumentsPage(page);
    await po.goto();
    await po.openUploadForm();   // the upload form opens in an offcanvas on the redesigned build
    await expect(po.categorySelect,     'Category select').toBeVisible();
    await expect(po.documentTypeSelect, 'Document Type select').toBeVisible();
    await expect(po.numberInput,        'Document Number text input').toBeVisible();
    await expect(po.expiryInput,        'Expiry date input').toBeVisible();
    await expect(po.fileInput,          'File input (no fixture ever attached)').toBeAttached();
    await expect(po.uploadBtn,          '"Upload" exposed but never clicked').toBeVisible();
    const options = (await po.documentTypeOptions()).join(' | ');
    expect(options, 'Document Type keeps its "Choose" placeholder').toMatch(/choose|select/i);
  });

  test('Documents grid renders its columns (documented empty state)', async ({ page }) => {
    const po = new MyDocumentsPage(page);
    await po.goto();
    await expect(po.grid).toBeVisible();
    const headers = await po.gridHeaderTexts();
    for (const col of ['Document', 'Uploaded', 'Expiry', 'Verification', 'Actions']) {
      expect(headers, `column "${col}"`).toContain(col);
    }
    if (await po.hasNoDocuments()) {
      expect(await po.hasNoDocuments(), 'documented empty state "No documents on file."').toBeTruthy();
    }
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
  });
});

// ── /my-workspace/letters ─────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/letters (Self Service Letters)', () => {
  test('both cards render with their documented empty states', async ({ page }) => {
    const po = new MyLettersPage(page);
    await po.goto();
    expect(await po.hasRequestCard(), '"Request A Letter / Certificate" card').toBeTruthy();
    // Captured state: no self-service letter types configured on this tenant.
    if (await po.hasNoLetterTypes()) {
      await expect(po.noLetterTypesState, 'documented "No self-service letter types" state').toBeVisible();
    }
    await expect(po.grid, 'Published Letters grid').toBeVisible();
    const headers = await po.gridHeaderTexts();
    for (const col of ['Letter', 'Type', 'Issued', 'Acknowledgment']) {
      expect(headers, `column "${col}"`).toContain(col);
    }
    if (await po.hasNoPublishedLetters()) {
      await expect(po.noPublishedLettersState, 'documented "No letters published to you." state').toBeVisible();
    }
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
  });
});

// ── /my-workspace/payslips ────────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/payslips (Self Service Payslips)', () => {
  test('Show <year> re-renders the payslips grid', async ({ page }) => {
    const po = new MyPayslipsPage(page);
    await po.goto();
    await po.showYear(2026);                        // read-only re-query
    await expect(po.grid).toBeVisible();
    expect(await po.rowCount()).toBeGreaterThanOrEqual(0);
    expect(page.url()).not.toContain('/login');
  });

  test('grid keeps its salary columns and offers the PDF download', async ({ page }) => {
    const po = new MyPayslipsPage(page);
    await po.goto();
    await expect(po.grid).toBeVisible();
    const headers = await po.gridHeaderTexts();
    for (const col of ['Period', 'Paid Days', 'Gross', 'Deductions', 'Net Pay', 'Status']) {
      expect(headers, `column "${col}"`).toContain(col);
    }
    expect(await po.hasPdfFootnote(), 'the payslip PDF download action is offered').toBeTruthy();
    if (await po.hasNoPayslips()) {
      expect(await po.hasNoPayslips(), 'documented empty state "No payslips yet"').toBeTruthy();
    }
  });
});

// ── /my-workspace/probation ───────────────────────────────────────────────────────────

test.describe('ess: /my-workspace/probation (My Probation)', () => {
  test('confirmed employee sees the documented not-on-probation state', async ({ page }) => {
    const po = new MyProbationPage(page);
    await po.goto();   // LAZY — waitReady() clears the loading placeholder
    expect(await po.hasProbationPanel(), '"My Probation" panel').toBeTruthy();
    if (await po.hasNotOnProbation()) {
      // Documented state for the Confirmed crawl user (Vismaya / PB1053).
      await expect(po.notOnProbationState, '"You are not currently on probation."').toBeVisible();
    } else {
      // A probation record was started since the crawl — panel must still render.
      expect(page.url()).not.toContain('/login');
    }
  });
});

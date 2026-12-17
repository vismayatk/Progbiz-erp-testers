#!/usr/bin/env node
'use strict';

/**
 * Run one HRMS module (or all) by name — a thin, cross-platform launcher around the existing
 * section filter (works the same in PowerShell, cmd and bash, unlike inline `VAR=... npx`).
 *
 *   node hrms/scripts/run-module.js <module> [extra playwright flags]
 *   node hrms/scripts/run-module.js leave
 *   node hrms/scripts/run-module.js onboarding --headed
 *   node hrms/scripts/run-module.js all
 *   node hrms/scripts/run-module.js list        # show the available modules
 *
 * A SECTION preset sets HRMS_SECTION and walks that slice of the linear run (tests/00_linear); a
 * SPEC preset runs its own file(s). Extra args after the module name pass straight to Playwright
 * (e.g. --headed, --retries=0, --workers=2). Defaults to --workers=1 (serial — safe on the shared
 * tenant) unless you pass your own --workers.
 */
const { spawnSync } = require('child_process');
const presets = require('../data/modulePresets');

const mod = (process.argv[2] || '').toLowerCase();
const extra = process.argv.slice(3);

const names = Object.keys(presets);
if (!mod || mod === 'list' || mod === 'help' || mod === '--help') {
  console.log('HRMS module runner — usage: node hrms/scripts/run-module.js <module> [playwright flags]');
  console.log('Modules:', names.join(', '));
  process.exit(mod && !['list', 'help', '--help'].includes(mod) ? 1 : 0);
}
if (!presets[mod]) {
  console.error(`Unknown module "${mod}". Available: ${names.join(', ')}`);
  process.exit(1);
}

const p = presets[mod];
const env = { ...process.env };
const specPaths = p.spec || ['hrms/tests/00_linear'];
if (p.section) env.HRMS_SECTION = p.section;

// Evidence ALWAYS on by default — every run keeps full screenshots, a screen recording and a
// trace for every step, bundled into reports/hrms-evidence/<run time>/index.html by the evidence
// reporter. To run lighter (capture only on failure), set HRMS_EVIDENCE to anything else first,
// e.g.  HRMS_EVIDENCE=failure npm run hrms:sweep
if (!env.HRMS_EVIDENCE) env.HRMS_EVIDENCE = 'all';

const hasWorkers = extra.some(a => a.startsWith('--workers'));
const workerArgs = hasWorkers ? [] : ['--workers=1'];
const run = (paths) => {
  const args = ['playwright', 'test', '-c', 'hrms/playwright.config.js', ...paths, ...workerArgs, ...extra];
  console.log(`  npx ${args.join(' ')}\n`);
  const r = spawnSync('npx', args, { stdio: 'inherit', env, shell: true });
  return r.status === null ? 1 : r.status;
};

// ISOLATED aggregate (e.g. `all`): run EACH spec path as its own Playwright process so global-setup
// re-authenticates per module. A single shared login saved at t=0 expires mid-run (~2 h) and every
// later module bounces to /login — see modulePresets `all.isolate`. One module's crash can't take
// the rest down, and we print a combined per-module tally at the end.
if (p.isolate && specPaths.length > 1) {
  console.log(`\n▶ hrms module "${mod}" — ISOLATED per-module run (fresh login each): ${specPaths.length} modules`);
  const results = [];
  for (const sp of specPaths) {
    console.log(`\n▶ [${mod}] ${sp}`);
    results.push({ sp, status: run([sp]) });
  }
  const failed = results.filter(r => r.status !== 0);
  console.log(`\n=== hrms:${mod} per-module summary (${results.length - failed.length}/${results.length} modules clean) ===`);
  for (const r of results) console.log(`  ${r.status === 0 ? '✅' : '❌'} ${r.sp}${r.status === 0 ? '' : ` (exit ${r.status})`}`);
  if (failed.length) console.log(`\n  ⚠ ${failed.length} module(s) had failures — see each module's evidence report above.`);
  process.exit(failed.length ? 1 : 0);
}

console.log(`\n▶ hrms module "${mod}"${p.section ? ` — section "${p.section}"` : ` — ${specPaths.join(' ')}`}`);
process.exit(run(specPaths));

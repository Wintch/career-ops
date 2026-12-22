#!/usr/bin/env node
// scheduled-chain.mjs — one command for an external scheduler (cron, a Hermes
// --no-agent job, systemd): runs the zero-token scans in a fixed order, one at a
// time, and prints ONE JSON summary a scheduler can format into a notification.
//
//   node scheduled-chain.mjs                                  # scan.mjs --verify only
//   node scheduled-chain.mjs --with-navent --with-liveness    # + Bumeran/ZonaJobs, + tracker liveness
//   node scheduled-chain.mjs --with-navent --parallel-navent  # Navent runs beside the scan, not after it
//   node scheduled-chain.mjs --step-timeout 1500              # kill any step that runs past 25 min
//   node scheduled-chain.mjs --with-liveness --liveness-min-score 3.5
//                                     # liveness skips Evaluated rows below 3.5 (a nightly run);
//                                     # leave it off on a weekly run so every row is still checked
//   node scheduled-chain.mjs --help
//
// Steps, in order (each a child `node` process in the checkout, so every script
// resolves the data root exactly as it does when run by hand):
//   1. scan      node scan.mjs --verify
//   2. navent    node scan-navent.mjs                                    (--with-navent)
//   3. liveness  node check-liveness.mjs --no-fallback --tracker --status=Evaluated,Applied
//                [--min-score=N]                                         (--with-liveness)
//   4. closing   node closing-soon.mjs                                   (always; no network)
//   5. terms     node watch-source-terms.mjs                             (always; not part of the outage rule)
//      ok: false here means a source's terms changed, or a page could not be read.
// With --parallel-navent, step 2 starts together with step 1 (they read different
// hosts and write only through pipeline-lock.mjs; see runChain), and step 3 waits
// for both. Off by default.
//
// Headless and zero-token by construction: no step can open a visible browser
// (`--no-fallback` is fixed, `scan.mjs --headed-fallback` is never passed) and no
// step calls a model. Nothing is evaluated, applied to or sent.
//
// The whole chain holds one lock (`data/.scheduled-chain.lock`, lib/dir-lock.mjs),
// so two scheduled runs never overlap. A second run that finds it held prints
// {"status":"busy"} and exits 0: that is a skipped run, not a failure. scan.mjs
// still takes the pipeline lock itself, so an interactive edit is safe either way.
//
// Every real run also appends one row to data/run-timings.tsv (see TIMINGS_HEADER):
// seconds per step plus how many companies the scan covered and how many postings it
// read, and the work behind each step's seconds: postings scan.mjs verified, pages
// scan-navent.mjs opened, the liveness --min-score and how many postings it checked
// (and how many of those an API answered). Without them a step's seconds cannot be
// compared across runs. A schedule suggestion should come from these rows, not
// from a guess.
//
// Exit code: 2 only when every network step that ran failed (a total outage:
// scan.mjs exits 2 when no target could be read). One failed step among working
// ones exits 0 and shows `ok: false` on that step. check-liveness.mjs exiting 1
// means it found expired or uncertain postings, which is a result, not a failure.

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { renameSyncWithRetry } from './lib/rename-retry.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from './path-resolver.mjs';
import { tryAcquireDirLockSync, releaseOrWarn } from './lib/dir-lock.mjs';

// Longest a scheduled-chain run on another host may legitimately hold the
// chain lock before this one treats it as abandoned (see the acquire below).
const CHAIN_FOREIGN_STALE_MS = 3 * 60 * 60_000;
import { isMainModule } from './lib/is-main-module.mjs';
import { parseMinScore } from './liveness-core.mjs';

const CODE_ROOT = dirname(fileURLToPath(import.meta.url));
const LIVENESS_STATUSES = 'Evaluated,Applied';
const TAIL_LINES = 8;

const USAGE = `Usage: node scheduled-chain.mjs [--with-navent [--parallel-navent]] [--with-liveness [--liveness-min-score <0-5>]] [--step-timeout <seconds>]

Runs scan.mjs --verify, then optionally scan-navent.mjs and
check-liveness.mjs --no-fallback --tracker --status=${LIVENESS_STATUSES} [--min-score=N],
then closing-soon.mjs and watch-source-terms.mjs, under one lock, and prints one
JSON summary. Steps run one at a time, except that --parallel-navent starts
scan-navent.mjs together with the scan.
Exit 2 only on a total outage; a busy lock prints {"status":"busy"} and exits 0.`;

/**
 * @param {string[]} argv
 * @returns {{withNavent: boolean, parallelNavent: boolean, withLiveness: boolean, livenessMinScore: number | null, stepTimeoutSec: number, help: boolean}}
 */
export function parseArgs(argv) {
  const opts = { withNavent: false, parallelNavent: false, withLiveness: false, livenessMinScore: null, stepTimeoutSec: 0, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--with-navent') opts.withNavent = true;
    else if (a === '--parallel-navent') opts.parallelNavent = true;
    else if (a === '--with-liveness') opts.withLiveness = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--step-timeout' || a.startsWith('--step-timeout=')) {
      const raw = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i];
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) throw new Error(`--step-timeout needs a number of seconds, got ${JSON.stringify(raw)}`);
      opts.stepTimeoutSec = n;
    } else if (a === '--liveness-min-score' || a.startsWith('--liveness-min-score=')) {
      const raw = a.includes('=') ? a.slice(a.indexOf('=') + 1) : argv[++i];
      const n = parseMinScore(raw);
      if (n === null) throw new Error(`--liveness-min-score needs a score from 0 to 5, got ${JSON.stringify(raw)}`);
      opts.livenessMinScore = n;
    } else throw new Error(`unknown argument: ${a}`);
  }
  if (opts.livenessMinScore !== null && !opts.withLiveness) throw new Error('--liveness-min-score requires --with-liveness');
  if (opts.parallelNavent && !opts.withNavent) throw new Error('--parallel-navent requires --with-navent');
  return opts;
}

/**
 * The steps a run will execute, in order.
 * @param {{withNavent: boolean, withLiveness: boolean, livenessMinScore?: number | null}} opts
 * @returns {Array<{name: string, script: string, args: string[], network: boolean}>}
 */
export function planSteps({ withNavent, withLiveness, livenessMinScore = null }) {
  const steps = [{ name: 'scan', script: 'scan.mjs', args: ['--verify'], network: true }];
  if (withNavent) steps.push({ name: 'navent', script: 'scan-navent.mjs', args: [], network: true });
  if (withLiveness) {
    const args = ['--no-fallback', '--tracker', `--status=${LIVENESS_STATUSES}`];
    if (livenessMinScore !== null) args.push(`--min-score=${livenessMinScore}`);
    steps.push({ name: 'liveness', script: 'check-liveness.mjs', args, network: true });
  }
  steps.push({ name: 'closing', script: 'closing-soon.mjs', args: [], network: false });
  // It does read the network, but `network` here means "counts for the outage
  // rule", and a readable terms page must not hide a scan that read nothing.
  steps.push({ name: 'terms', script: 'watch-source-terms.mjs', args: [], network: false });
  return steps;
}

/** Unchecked inbox lines (`- [ ] ...`) in pipeline.md text. */
export function countPending(text) {
  return typeof text === 'string' ? (text.match(/^- \[ \] /gm) || []).length : 0;
}

/**
 * The `new_added` of the scan-runs.tsv row a run appended, or null when the
 * file gained no row (the scan crashed before writing one).
 * @param {string} before
 * @param {string} after
 * @returns {number | null}
 */
export function newAddedFromScanRuns(before, after) {
  const rows = (t) => (typeof t === 'string' ? t.split('\n').filter((l) => l.trim()) : []);
  const a = rows(after);
  if (a.length < 2 || a.length <= rows(before).length) return null;
  const col = a[0].split('\t').indexOf('new_added');
  if (col < 0) return null;
  const n = Number(a[a.length - 1].split('\t')[col]);
  return Number.isFinite(n) ? n : null;
}

/** The "New offers: N" count scan-navent.mjs prints, or null. */
export function parseNaventNew(stdout) {
  const m = typeof stdout === 'string' ? stdout.match(/^New offers:\s+(\d+)\s*$/m) : null;
  return m ? Number(m[1]) : null;
}

/**
 * How many new postings scan.mjs sent to liveness verification. scan.mjs prints
 * the "Verifying liveness of N new offer(s)" line only when N > 0, so a scan that
 * finished without it verified none; a failed scan without it is unknown (null).
 * @param {string} stdout
 * @param {boolean} finished whether the scan step exited cleanly
 * @returns {number | null}
 */
export function parseScanVerified(stdout, finished) {
  const m = typeof stdout === 'string' ? stdout.match(/^Verifying liveness of (\d+) new offer/m) : null;
  if (m) return Number(m[1]);
  return finished ? 0 : null;
}

/** The "Navigations: N (cap M)" count scan-navent.mjs prints, or null. */
export function parseNaventNavigations(stdout) {
  const m = typeof stdout === 'string' ? stdout.match(/^Navigations:\s+(\d+)/m) : null;
  return m ? Number(m[1]) : null;
}

/**
 * check-liveness.mjs's closing "Results:" line as {checked, viaApi}, or null.
 * @param {string} stdout
 * @returns {{checked: number, viaApi: number} | null}
 */
export function parseLivenessResults(stdout) {
  const m = typeof stdout === 'string'
    ? stdout.match(/^Results: (\d+) active\s+(\d+) expired\s+(\d+) uncertain\s+\((\d+) via API/m)
    : null;
  if (!m) return null;
  return { checked: Number(m[1]) + Number(m[2]) + Number(m[3]), viaApi: Number(m[4]) };
}

/**
 * Expired postings from check-liveness.mjs output: the `❌ expired` lines, each
 * with its tracker label and the indented reason line that follows it.
 * @param {string} stdout
 * @returns {Array<{label: string, url: string, reason: string}>}
 */
export function parseLivenessExpired(stdout) {
  const lines = typeof stdout === 'string' ? stdout.split('\n') : [];
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^❌ expired\s+(?:\(api\)\s+)?(.*?)\s*(https?:\/\/\S+)\s*$/);
    if (!m) continue;
    const next = lines[i + 1] ?? '';
    out.push({ label: m[1].trim(), url: m[2], reason: /^\s{4,}\S/.test(next) ? next.trim() : '' });
  }
  return out;
}

// Columns are only ever appended at the end: appendTimingRow upgrades an older
// header in place, and the rows written under it keep their meaning.
export const TIMINGS_HEADER = 'started_at\tstatus\ttotal_s\tscan_s\tnavent_s\tliveness_s\tclosing_s\tcompanies\tfound\tnew_added\tpending_inbox\tfailed_steps'
  + '\tscan_verified\tnavent_navigations\tliveness_min_score\tliveness_checked\tliveness_via_api\tnavent_mode\n';

/**
 * The last data row of scan-runs.tsv as {column: value}, or null when there is
 * none or it is older than `sinceIso` (the scan crashed before writing a row).
 * @param {string} text
 * @param {string} [sinceIso]
 */
export function lastScanRunRow(text, sinceIso) {
  const rows = typeof text === 'string' ? text.split('\n').filter((l) => l.trim()) : [];
  if (rows.length < 2) return null;
  const head = rows[0].split('\t');
  const cells = rows[rows.length - 1].split('\t');
  const row = Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  if (sinceIso && !(row.timestamp >= sinceIso)) return null;
  return row;
}

/**
 * One run-timings.tsv line (no trailing newline). Seconds are blank for a step
 * that did not run, so "skipped" and "took 0 s" stay different.
 * @param {{startedAt: string, finishedAt: string, status: string, steps: Array<{name: string, ok: boolean, seconds: number}>, newAddedTotal: number, pendingInbox: number, parallelNavent?: boolean,
 *          work?: {scanVerified?: number | null, naventNavigations?: number | null, livenessMinScore?: number | null, livenessChecked?: number | null, livenessViaApi?: number | null}}} summary
 * @param {Record<string, string> | null} scanRow
 */
export function buildTimingRow(summary, scanRow) {
  const secs = (name) => {
    const st = summary.steps.find((x) => x.name === name);
    return st ? String(st.seconds) : '';
  };
  const total = Math.max(0, Math.round((Date.parse(summary.finishedAt) - Date.parse(summary.startedAt)) / 100) / 10);
  const failed = summary.steps.filter((x) => !x.ok).map((x) => x.name).join(',');
  const work = summary.work ?? {};
  const ran = (name) => summary.steps.some((x) => x.name === name);
  const num = (v) => (Number.isFinite(v) ? String(v) : '');
  return [
    summary.startedAt, summary.status, String(Number.isFinite(total) ? total : ''),
    secs('scan'), secs('navent'), secs('liveness'), secs('closing'),
    scanRow?.companies ?? '', scanRow?.found ?? '', String(summary.newAddedTotal), String(summary.pendingInbox), failed,
    num(work.scanVerified), num(work.naventNavigations),
    // "all" says liveness ran with no --min-score, which a blank could not tell
    // apart from "liveness did not run".
    ran('liveness') ? (work.livenessMinScore ?? 'all') : '',
    num(work.livenessChecked), num(work.livenessViaApi),
    // With navent running beside the scan, scan_s and navent_s overlap and only
    // total_s says what the run cost; this column keeps the two kinds apart.
    ran('navent') ? (summary.parallelNavent ? 'parallel' : 'sequential') : '',
  ].join('\t');
}

/**
 * Append one row, writing the header on first use. A file whose header is an
 * older, shorter TIMINGS_HEADER (columns are only ever added at the end) gets
 * its header line replaced first, so its old rows just read blank in the new
 * columns. Any other header is left alone.
 * @param {string} filePath @param {string} row
 */
export function appendTimingRow(filePath, row) {
  mkdirSync(dirname(filePath), { recursive: true });
  if (!existsSync(filePath)) writeFileSync(filePath, TIMINGS_HEADER, 'utf8');
  else {
    const text = readFileSync(filePath, 'utf8');
    const nl = text.indexOf('\n');
    const head = nl < 0 ? text : text.slice(0, nl);
    const want = TIMINGS_HEADER.trimEnd();
    if (head !== want && head.length > 0 && want.startsWith(`${head}\t`)) {
      const tmp = `${filePath}.tmp-${process.pid}`;
      writeFileSync(tmp, want + (nl < 0 ? '\n' : text.slice(nl)), 'utf8');
      renameSyncWithRetry(tmp, filePath);
    }
  }
  appendFileSync(filePath, `${row}\n`, 'utf8');
}

/** @param {string} text */
function tail(text) {
  return typeof text === 'string' ? text.trimEnd().split('\n').slice(-TAIL_LINES).join('\n') : '';
}

/**
 * Whether a finished step counts as failed for the outage rule.
 * @param {string} name
 * @param {{code: number | null, timedOut: boolean}} r
 */
function stepFailed(name, r) {
  if (r.timedOut || r.code === null) return true;
  if (name === 'liveness') return r.code !== 0 && r.code !== 1;
  return r.code !== 0;
}

/**
 * Run one script as a child `node` process. Resolves, never rejects.
 * @param {{script: string, args: string[]}} step
 * @param {{timeoutMs: number}} opts
 * @returns {Promise<{code: number | null, signal: string | null, timedOut: boolean, stdout: string, stderr: string, ms: number}>}
 */
export function runNodeScript(step, { timeoutMs }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [join(CODE_ROOT, step.script), ...step.args], {
      cwd: CODE_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    let killer = null;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      killer = setTimeout(() => child.kill('SIGKILL'), 10_000);
    }, timeoutMs) : null;
    child.on('error', (err) => {
      stderr += `\n${err.message}`;
    });
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer);
      if (killer) clearTimeout(killer);
      resolve({ code, signal, timedOut, stdout, stderr, ms: Date.now() - started });
    });
  });
}

/**
 * Run the chain and build the summary. `run` is injectable for tests.
 * With `parallelNavent`, scan-navent.mjs starts together with scan.mjs instead of
 * after it. They read different hosts (Navent only Bumeran/ZonaJobs, which no
 * portals.yml board uses), both write pipeline.md and scan-history.tsv only
 * through pipeline-lock.mjs, and neither dedups against what the other adds in
 * the same run: scan.mjs freezes its dedup snapshot at start and Navent's
 * company+role keys are per run, so the order never changed what either finds.
 * Every later step still waits for both. The summary keeps the steps in plan
 * order, so readers see the same shape either way.
 * @param {{root: string, pipelinePath?: string, withNavent?: boolean, parallelNavent?: boolean, withLiveness?: boolean, livenessMinScore?: number | null, stepTimeoutSec?: number,
 *          run?: typeof runNodeScript, now?: () => Date}} opts
 */
export async function runChain({ root, pipelinePath, withNavent = false, parallelNavent = false, withLiveness = false, livenessMinScore = null, stepTimeoutSec = 0, run = runNodeScript, now = () => new Date() }) {
  const pipeline = pipelinePath || join(root, 'data', 'pipeline.md');
  const scanRuns = join(root, 'data', 'scan-runs.tsv');
  const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');

  const startedAt = now().toISOString();
  const pendingBefore = countPending(read(pipeline));
  const summary = {
    status: 'ok',
    startedAt,
    parallelNavent: Boolean(withNavent && parallelNavent),
    finishedAt: '',
    newAdded: { scan: null, navent: null },
    newAddedTotal: 0,
    pendingBefore,
    pendingInbox: pendingBefore,
    expired: [],
    closingSoon: [],
    overdue: [],
    work: {
      scanVerified: null,
      naventNavigations: null,
      livenessMinScore: withLiveness ? livenessMinScore : null,
      livenessChecked: null,
      livenessViaApi: null,
    },
    steps: [],
  };

  const networkOk = [];
  const steps = planSteps({ withNavent, withLiveness, livenessMinScore });
  const runsBefore = read(scanRuns);
  const timeoutMs = stepTimeoutSec * 1000;
  // The Navent run started early, beside the scan; its step below awaits it.
  const early = summary.parallelNavent
    ? new Map(steps.filter((st) => st.name === 'navent').map((st) => [st.name, run(st, { timeoutMs })]))
    : new Map();
  for (const step of steps) {
    const r = await (early.get(step.name) ?? run(step, { timeoutMs }));
    const failed = stepFailed(step.name, r);
    const entry = { name: step.name, ok: !failed, exitCode: r.code, signal: r.signal ?? null, timedOut: r.timedOut, seconds: Math.round(r.ms / 100) / 10 };
    if (failed) entry.stderrTail = tail(r.stderr) || tail(r.stdout);
    summary.steps.push(entry);
    if (step.network) networkOk.push(!failed);

    if (step.name === 'scan') {
      summary.newAdded.scan = newAddedFromScanRuns(runsBefore, read(scanRuns));
      summary.work.scanVerified = parseScanVerified(r.stdout, !failed);
    } else if (step.name === 'navent') {
      summary.newAdded.navent = parseNaventNew(r.stdout);
      summary.work.naventNavigations = parseNaventNavigations(r.stdout);
    } else if (step.name === 'liveness') {
      summary.expired = parseLivenessExpired(r.stdout);
      const res = parseLivenessResults(r.stdout);
      summary.work.livenessChecked = res?.checked ?? null;
      summary.work.livenessViaApi = res?.viaApi ?? null;
    }
    else if (step.name === 'closing' && !failed) {
      try {
        const report = JSON.parse(r.stdout);
        summary.closingSoon = Array.isArray(report.closingSoon) ? report.closingSoon : [];
        summary.overdue = Array.isArray(report.overdue) ? report.overdue : [];
      } catch {
        entry.ok = false;
        entry.stderrTail = 'closing-soon.mjs did not print JSON';
      }
    }
  }

  summary.newAddedTotal = (summary.newAdded.scan ?? 0) + (summary.newAdded.navent ?? 0);
  summary.pendingInbox = countPending(read(pipeline));
  if (networkOk.length > 0 && networkOk.every((ok) => !ok)) summary.status = 'outage';
  summary.finishedAt = now().toISOString();
  return summary;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`scheduled-chain: ${err.message}\n\n${USAGE}`);
    process.exit(1);
  }
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  const root = getCareerOpsRoot();
  const lock = tryAcquireDirLockSync(join(root, 'data', '.scheduled-chain.lock'), {
    staleMs: 60_000,
    // The chain holds this lock for its whole run. A
    // holder on another host or container sharing data/ cannot be checked by
    // pid, so it is judged by age, and the age must outlast a full run.
    foreignStaleMs: CHAIN_FOREIGN_STALE_MS,
    createParent: true,
    owner: { tool: 'scheduled-chain' },
  });
  if (!lock) {
    console.log(JSON.stringify({ status: 'busy', note: 'another scheduled-chain run holds data/.scheduled-chain.lock' }));
    return;
  }
  let summary;
  try {
    summary = await runChain({ root, pipelinePath: process.env.CAREER_OPS_PIPELINE, ...opts });
  } finally {
    releaseOrWarn(lock);
  }
  try {
    const runsPath = join(root, 'data', 'scan-runs.tsv');
    const scanRow = lastScanRunRow(existsSync(runsPath) ? readFileSync(runsPath, 'utf8') : '', summary.startedAt);
    appendTimingRow(join(root, 'data', 'run-timings.tsv'), buildTimingRow(summary, scanRow));
  } catch (err) {
    console.error(`scheduled-chain: could not record timings: ${err.message}`);
  }
  console.log(JSON.stringify(summary, null, 2));
  if (summary.status === 'outage') process.exitCode = 2;
}

if (isMainModule(import.meta.url)) await main();

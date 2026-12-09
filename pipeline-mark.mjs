#!/usr/bin/env node
/**
 * pipeline-mark.mjs — record triage and evaluation outcomes in data/pipeline.md
 * from a decisions file, so nobody hand-edits the inbox.
 *
 * After a triage batch or a round of full evaluations the pending lines still
 * read `- [ ]`. Marking them by hand is slow and error-prone, and a FAIL that
 * is marked but not logged is the silent black box modes/pipeline.md → "Discard
 * log" forbids. This script applies one decisions file under the pipeline lock:
 *
 *   fail       the pending line stays where it is, becomes `- [x] ... | triage
 *              DATE: FAIL 2.9/5 — reason`, and one row is appended to
 *              data/discard.log (`{ISO8601}\t{url}\ttriage FAIL 2.9/5: reason`).
 *   evaluated  the pending line is removed and a `- [x] #NNN | url | Company |
 *              Role | 4.2/5 | PDF ❌` row goes to the top of "Processed" (the
 *              shape modes/pipeline.md step 2f writes). No discard.log row.
 *
 * Decisions file: one row per line, TAB separated, `#` starts a comment.
 *
 *   fail<TAB>url<TAB>score<TAB>reason        (score `-` = rejected on the title, never scored)
 *   evaluated<TAB>url<TAB>score<TAB>report-number[<TAB>pdf]     (pdf: yes|no, default no)
 *
 * Only `- [ ] ` lines inside the "Pending" section are touched. A url that is
 * not pending (already marked, not in the inbox, or two different lines) is
 * reported and skipped, never guessed. A `local:jds/...` line matches on the
 * http(s) url in its second column.
 *
 * Dry run by default. `--apply` writes (pipeline.md first, then discard.log).
 *
 * Usage:
 *   node pipeline-mark.mjs --from decisions.tsv [--file data/pipeline.md]
 *                          [--log data/discard.log] [--date YYYY-MM-DD]
 *                          [--apply] [--json]
 */

import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'fs';
import { join } from 'path';
import { getCareerOpsRoot } from './path-resolver.mjs';
import { isMainModule } from './lib/is-main-module.mjs';
import { withPipelineLock } from './pipeline-lock.mjs';
import { flagValue, hasFlag } from './lib/cli-flags.mjs';

const PENDING_PREFIX = '- [ ] ';

/** Strip what would break the pipe-delimited line or the TSV log. */
function clean(text) {
  return String(text ?? '').replace(/[\t\r\n]+/g, ' ').replace(/\s*\|\s*/g, ' / ').replace(/\s+/g, ' ').trim();
}

function normScore(raw, allowNone = false) {
  if (allowNone && String(raw ?? '').trim() === '-') return '-';
  const m = String(raw ?? '').trim().match(/^(\d(?:\.\d)?)(?:\s*\/\s*5)?$/);
  return m ? m[1] : null;
}

/**
 * Parse a decisions file. Returns { rows, errors }; a malformed row is an
 * error and never a silent skip.
 */
export function parseDecisions(text) {
  const rows = [];
  const errors = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const lineNo = i + 1;
    if (!raw.trim() || raw.trimStart().startsWith('#')) return;
    const cols = raw.split('\t').map((c) => c.trim());
    const [action, url, score, ...rest] = cols;
    if (action !== 'fail' && action !== 'evaluated') {
      errors.push(`line ${lineNo}: action must be fail or evaluated, got "${action}"`);
      return;
    }
    if (!/^https?:\/\//i.test(url || '')) { errors.push(`line ${lineNo}: missing http(s) url`); return; }
    const s = normScore(score, action === 'fail');
    if (s === null) { errors.push(`line ${lineNo}: score must look like 3.2 or 3.2/5${action === 'fail' ? ' (or - for a posting rejected on its title, unscored)' : ''}, got "${score}"`); return; }
    if (action === 'fail') {
      const reason = clean(rest.join(' '));
      if (!reason) { errors.push(`line ${lineNo}: a fail row needs a reason`); return; }
      rows.push({ action, url, score: s, reason, lineNo });
    } else {
      const report = (rest[0] || '').replace(/^#/, '');
      if (!/^\d{1,6}$/.test(report) || Number(report) === 0) {
        errors.push(`line ${lineNo}: an evaluated row needs a report number, got "${rest[0] ?? ''}"`);
        return;
      }
      const pdf = (rest[1] || 'no').toLowerCase();
      if (pdf !== 'yes' && pdf !== 'no') { errors.push(`line ${lineNo}: pdf must be yes or no, got "${rest[1]}"`); return; }
      rows.push({ action, url, score: s, report: report.padStart(3, '0'), pdf: pdf === 'yes', lineNo });
    }
  });
  return { rows, errors };
}

/** The http(s) url of a pending line: first column, or second after `local:`. */
export function pendingUrl(line) {
  const cols = line.slice(PENDING_PREFIX.length).split(' | ');
  const first = (cols[0] || '').trim();
  if (/^https?:\/\//i.test(first)) return first;
  const second = (cols[1] || '').trim();
  return /^https?:\/\//i.test(second) ? second : null;
}

/**
 * Apply decisions to the pipeline lines. Pure: returns new lines, log rows and a
 * per-row outcome. `now` and `date` are injectable for tests.
 */
export function applyDecisions(lines, rows, date, now = new Date()) {
  const ts = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const out = [...lines];
  const log = [];
  const outcomes = [];
  const processedRows = [];
  const removed = new Set();

  const pendingStart = out.findIndex((l) => /^##\s+Pending\b/i.test(l));
  let pendingEnd = out.findIndex((l, i) => i > pendingStart && /^##\s+/.test(l));
  if (pendingEnd === -1) pendingEnd = out.length;

  for (const row of rows) {
    const hits = [];
    if (pendingStart !== -1) {
      for (let i = pendingStart + 1; i < pendingEnd; i++) {
        if (removed.has(i) || !out[i].startsWith(PENDING_PREFIX)) continue;
        if (pendingUrl(out[i]) === row.url) hits.push(i);
      }
    }
    if (hits.length === 0) { outcomes.push({ ...row, status: 'not-pending' }); continue; }
    if (hits.length > 1) { outcomes.push({ ...row, status: 'ambiguous', lines: hits.map((h) => h + 1) }); continue; }
    const idx = hits[0];
    const body = out[idx].slice(PENDING_PREFIX.length);
    if (row.action === 'fail') {
      const label = row.score === '-' ? 'FAIL' : `FAIL ${row.score}/5`;
      out[idx] = `- [x] ${body} | triage ${date}: ${label} — ${row.reason}`;
      log.push(`${ts}\t${row.url}\ttriage ${label}: ${row.reason}`);
    } else {
      const cols = body.split(' | ').map((c) => c.trim());
      const at = /^https?:\/\//i.test(cols[0]) ? 0 : 1;
      const company = clean(cols[at + 1] || '');
      const role = clean(cols[at + 2] || '');
      processedRows.push(`- [x] #${row.report} | ${row.url} | ${company} | ${role} | ${row.score}/5 | PDF ${row.pdf ? '✅' : '❌'}`);
      removed.add(idx);
    }
    outcomes.push({ ...row, status: 'ok', line: idx + 1 });
  }

  let result = out.filter((_, i) => !removed.has(i));
  if (processedRows.length) {
    let p = result.findIndex((l) => /^##\s+Processed\b/i.test(l));
    if (p === -1) {
      result.push('', '## Processed', '');
      p = result.length - 3;
    }
    // Keep the blank line that follows the heading; newest rows go first.
    const at = result[p + 1] !== undefined && result[p + 1].trim() === '' ? p + 2 : p + 1;
    result = [...result.slice(0, at), ...processedRows, ...result.slice(at)];
  }
  return { lines: result, log, outcomes };
}

function usage() {
  console.log('Usage: node pipeline-mark.mjs --from decisions.tsv [--file F] [--log F] [--date YYYY-MM-DD] [--apply] [--json]');
}

const KNOWN = new Set(['--from', '--file', '--log', '--date', '--apply', '--json', '--help', '-h']);

async function main() {
  const argv = process.argv.slice(2);
  for (const a of argv) {
    const name = a.startsWith('--') ? a.split('=')[0] : a;
    if (a.startsWith('-') && !KNOWN.has(name)) { console.error(`unknown argument: ${a}`); usage(); process.exit(1); }
  }
  if (hasFlag(argv, '--help') || argv.includes('-h')) { usage(); return; }
  const from = flagValue(argv, '--from');
  if (!from) { console.error('--from <decisions file> is required'); usage(); process.exit(1); }
  if (!existsSync(from)) { console.error(`decisions file not found: ${from}`); process.exit(1); }

  const root = getCareerOpsRoot();
  const file = flagValue(argv, '--file') || join(root, 'data', 'pipeline.md');
  const logFile = flagValue(argv, '--log') || join(root, 'data', 'discard.log');
  const date = flagValue(argv, '--date') || new Date().toISOString().slice(0, 10);
  const apply = hasFlag(argv, '--apply');
  const json = hasFlag(argv, '--json');
  if (!existsSync(file)) { console.error(`pipeline file not found: ${file}`); process.exit(1); }

  const { rows, errors } = parseDecisions(readFileSync(from, 'utf8'));
  if (errors.length) {
    for (const e of errors) console.error(e);
    console.error('nothing written: fix the decisions file first');
    process.exit(1);
  }

  const run = () => {
    const text = readFileSync(file, 'utf8');
    const result = applyDecisions(text.split('\n'), rows, date);
    const skipped = result.outcomes.filter((o) => o.status !== 'ok');
    if (apply) {
      writeFileSync(file, result.lines.join('\n'), 'utf8');
      if (result.log.length) appendFileSync(logFile, result.log.join('\n') + '\n', 'utf8');
    }
    return { result, skipped };
  };

  const { result, skipped } = apply ? await withPipelineLock(file, async () => run()) : run();
  const ok = result.outcomes.filter((o) => o.status === 'ok');
  if (json) {
    console.log(JSON.stringify({ applied: apply, marked: ok.length, logged: result.log.length, skipped }, null, 2));
  } else {
    const fails = ok.filter((o) => o.action === 'fail').length;
    const evals = ok.filter((o) => o.action === 'evaluated').length;
    console.log(`${apply ? 'APPLIED' : 'DRY RUN'}: ${fails} fail marked + logged, ${evals} evaluated moved to Processed, ${skipped.length} skipped`);
    for (const o of skipped) console.log(`  skipped (${o.status}) line ${o.lineNo}: ${o.url}`);
    if (!apply) console.log('(dry run: pass --apply to write)');
  }
  if (skipped.length) process.exitCode = 3;
}

if (isMainModule(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}

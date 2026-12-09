import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { spawnSync } from 'child_process';
import { pass, fail, ROOT, NODE } from './helpers.mjs';
import { parseDecisions, pendingUrl, applyDecisions } from '../pipeline-mark.mjs';

console.log('\npipeline-mark (record triage/evaluation outcomes in the inbox)');

function check(label, ok, detail = '') {
  if (ok) pass(label); else fail(`${label}${detail ? `: ${detail}` : ''}`);
}

const pending = (url, co = 'Acme', role = 'SRE') => `- [ ] ${url} | ${co} | ${role} | Remote | posted: 2026-12-01`;
const LINES = [
  '# Pipeline', '', '## Pending', '',
  pending('https://x.test/a'),
  pending('https://x.test/b', 'Beta', 'DevOps Cloud'),
  '- [ ] local:jds/c.md | https://x.test/c | Agency | Cloud | needs_confirmation 2026-11-18: ask',
  pending('https://x.test/dup'),
  pending('https://x.test/dup'),
  '- [x] https://x.test/done | Old | Old | Remote',
  '', '## Processed', '',
  '- [x] #300 | https://x.test/old | Old | Role | 2.0/5 | PDF ❌',
  '',
];
const NOW = new Date('2026-12-09T15:04:05.678Z');

// parseDecisions
const good = parseDecisions('# c\nfail\thttps://x.test/a\t2.9\tno encaja\nevaluated\thttps://x.test/b\t4.2/5\t#381\tyes\n');
check('parses a fail and an evaluated row', good.errors.length === 0 && good.rows.length === 2);
check('score keeps its digits, report is zero-padded', good.rows[0].score === '2.9' && good.rows[1].score === '4.2' && good.rows[1].report === '381');
check('pdf column yes is read', good.rows[1].pdf === true);
check('an unknown action is an error', parseDecisions('skip\thttps://x.test/a\t2\tx').errors.length === 1);
check('a fail without reason is an error', parseDecisions('fail\thttps://x.test/a\t2.0\t').errors.length === 1);
check('a bad score is an error', parseDecisions('fail\thttps://x.test/a\tabc\tr').errors.length === 1);
check('report 0 is an error', parseDecisions('evaluated\thttps://x.test/a\t3.0\t0').errors.length === 1);
check('a non-url is an error', parseDecisions('fail\tnot-a-url\t2.0\tr').errors.length === 1);
check('a pipe in the reason cannot break the line', parseDecisions('fail\thttps://x.test/a\t2.0\ta | b').rows[0].reason === 'a / b');

check('a fail may be unscored with -', parseDecisions('fail\thttps://x.test/a\t-\ttitulo').rows[0].score === '-');
check('an evaluated row cannot be unscored', parseDecisions('evaluated\thttps://x.test/a\t-\t5').errors.length === 1);
check('an unscored fail writes FAIL without /5', applyDecisions(LINES, parseDecisions('fail\thttps://x.test/a\t-\ttitulo').rows, '2026-12-09', NOW).lines.some((l) => l.endsWith('triage 2026-12-09: FAIL — titulo')));

// pendingUrl
check('pendingUrl reads column 1', pendingUrl(pending('https://x.test/a')) === 'https://x.test/a');
check('pendingUrl reads the http url behind local:jds', pendingUrl(LINES[6]) === 'https://x.test/c');

// applyDecisions
const rows = parseDecisions([
  'fail\thttps://x.test/a\t2.9\tbrecha de stack',
  'evaluated\thttps://x.test/b\t4.2\t381\tno',
  'fail\thttps://x.test/c\t2.0\tagencia',
  'fail\thttps://x.test/done\t1.0\tya marcado',
  'fail\thttps://x.test/dup\t2.0\trepetido',
  'fail\thttps://x.test/missing\t2.0\tausente',
].join('\n')).rows;
const r = applyDecisions(LINES, rows, '2026-12-09', NOW);
const text = r.lines.join('\n');
check('a fail line is marked in place with date, score and reason',
  text.includes('- [x] https://x.test/a | Acme | SRE | Remote | posted: 2026-12-01 | triage 2026-12-09: FAIL 2.9/5 — brecha de stack'));
check('a local:jds line can be failed too', text.includes('- [x] local:jds/c.md | https://x.test/c | Agency'));
check('an evaluated line leaves Pending', !text.includes('- [ ] https://x.test/b'));
check('an evaluated row lands first in Processed, with company, role and PDF flag',
  r.lines[r.lines.indexOf('## Processed') + 2] === '- [x] #381 | https://x.test/b | Beta | DevOps Cloud | 4.2/5 | PDF ❌');
check('older Processed rows are untouched', text.includes('- [x] #300 | https://x.test/old'));
check('an already marked url is reported not-pending', r.outcomes.find((o) => o.url.endsWith('/done')).status === 'not-pending');
check('a url that is not in the inbox is reported not-pending', r.outcomes.find((o) => o.url.endsWith('/missing')).status === 'not-pending');
check('a url on two pending lines is ambiguous and left alone',
  r.outcomes.find((o) => o.url.endsWith('/dup')).status === 'ambiguous' && r.lines.filter((l) => l.startsWith('- [ ] https://x.test/dup')).length === 2);
check('one discard.log row per fail, three tab-separated fields',
  r.log.length === 2 && r.log.every((l) => l.split('\t').length === 3) && r.log[0].startsWith('2026-12-09T15:04:05Z\thttps://x.test/a\ttriage FAIL 2.9/5: '));
check('an evaluated row writes no discard.log row', !r.log.some((l) => l.includes('x.test/b')));

// CLI
const dir = mkdtempSync(join(tmpdir(), 'pipeline-mark-'));
try {
  const file = join(dir, 'pipeline.md');
  const logf = join(dir, 'discard.log');
  const dec = join(dir, 'decisions.tsv');
  const body = LINES.join('\n');
  writeFileSync(file, body);
  writeFileSync(dec, 'fail\thttps://x.test/a\t2.9\tbrecha\nevaluated\thttps://x.test/b\t4.2\t381\n');
  const env = { ...process.env, CAREER_OPS_ROOT: dir };
  const base = ['pipeline-mark.mjs', '--from', dec, '--file', file, '--log', logf, '--date', '2026-12-09'];
  const dry = spawnSync(NODE, base, { cwd: ROOT, env, encoding: 'utf8' });
  check('dry run exits 0 and writes nothing', dry.status === 0 && readFileSync(file, 'utf8') === body && !existsSync(logf), dry.stderr);
  const app = spawnSync(NODE, [...base, '--apply'], { cwd: ROOT, env, encoding: 'utf8' });
  const after = readFileSync(file, 'utf8');
  check('--apply marks, moves and logs', app.status === 0 && after.includes('FAIL 2.9/5') && after.includes('#381 | https://x.test/b')
    && readFileSync(logf, 'utf8').trim().split('\n').length === 1, app.stderr);
  const again = spawnSync(NODE, [...base, '--apply'], { cwd: ROOT, env, encoding: 'utf8' });
  check('a second run changes nothing and exits 3 with the skipped rows', again.status === 3 && readFileSync(file, 'utf8') === after
    && readFileSync(logf, 'utf8').trim().split('\n').length === 1);
  writeFileSync(dec, 'bogus\thttps://x.test/a\t2.9\tx\n');
  const bad = spawnSync(NODE, [...base, '--apply'], { cwd: ROOT, env, encoding: 'utf8' });
  check('a malformed decisions file writes nothing and exits 1', bad.status === 1 && readFileSync(file, 'utf8') === after);
  const unk = spawnSync(NODE, ['pipeline-mark.mjs', '--from', dec, '--aply'], { cwd: ROOT, env, encoding: 'utf8' });
  check('an unknown flag is refused', unk.status === 1 && /unknown argument/.test(unk.stderr));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

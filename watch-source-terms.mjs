#!/usr/bin/env node
// watch-source-terms.mjs — has a source changed the terms we use it under?
//
//   node watch-source-terms.mjs               # check every source in the registry
//   node watch-source-terms.mjs --json
//   node watch-source-terms.mjs --accept ID   # after reading the change: record the new text as reviewed
//
// The registry is data-static/source-terms.json: for each source, the pages that
// govern our use of it and the hash of each as last reviewed. Nothing is turned
// off automatically. A change is reported for a person to read and decide
// (docs/SOURCE_CREDITS.md → "When the terms change").
//
// The text last seen as reviewed is also kept under {data root}/data/source-terms/,
// so a change is shown line by line instead of only as "different".
//
// Exit: 0 unchanged · 1 something changed · 2 a page could not be read (and nothing changed).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCareerOpsRoot } from './path-resolver.mjs';
import { makeHttpCtx } from './providers/_http.mjs';
import { isMainModule } from './lib/is-main-module.mjs';

// Ships with the code (system layer), unlike the snapshots under the data root.
export const REGISTRY_PATH = fileURLToPath(new URL('./data-static/source-terms.json', import.meta.url));
const USER_AGENT = 'career-ops/source-terms-watch';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * The words of a page, one block per line, so that markup, class names and
 * script changes do not count as a change of terms. An HTML page is read inside
 * its <main> element when it has one (header and footer change on their own).
 */
export function pageText(body) {
  let text = String(body ?? '');
  if (/<html|<!doctype/i.test(text.slice(0, 500))) {
    text = /<main[\s>][\s\S]*<\/main>/i.exec(text)?.[0] ?? text;
    text = text
      .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/<\/?(p|h[1-6]|li|ul|ol|div|section|tr|br|main)\b[^>]*>/gi, '\n')
      .replace(/<[^>]*(>?)/g, (_m, end) => (end ? '' : ' '))
      .replace(/&(\w+);/g, (m, name) => ENTITIES[name] ?? m)
      .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
        const code = parseInt(n, hex ? 16 : 10);
        return code <= 0x10ffff ? String.fromCodePoint(code) : m;
      });
  }
  return text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

export const hashText = (text) => createHash('sha256').update(text).digest('hex');

/** Lines present on one side only. Enough to find the clause that moved. */
export function changedLines(before, after) {
  const a = new Set(before.split('\n'));
  const b = new Set(after.split('\n'));
  return {
    removed: [...a].filter((l) => !b.has(l)),
    added: [...b].filter((l) => !a.has(l)),
  };
}

/**
 * Check one registry. Pure apart from `fetchText` and the snapshot callbacks.
 * @returns {Promise<Array<{source: string, document: string, url: string, status: 'unchanged'|'changed'|'unreachable', sha256?: string, text?: string, removed?: string[], added?: string[], error?: string}>>}
 */
export async function checkSources(registry, { fetchText, readSnapshot = () => null, writeSnapshot = () => {} }) {
  const results = [];
  for (const source of registry.sources ?? []) {
    for (const doc of source.documents ?? []) {
      const base = { source: source.id, document: doc.name, url: doc.url };
      let text;
      try {
        text = pageText(await fetchText(doc.url));
      } catch (err) {
        results.push({ ...base, status: 'unreachable', error: err.message });
        continue;
      }
      // An empty or error page is not new terms.
      if (text.length < (doc.name === 'robots' ? 10 : 200)) {
        results.push({ ...base, status: 'unreachable', error: `only ${text.length} characters read` });
        continue;
      }
      const sha256 = hashText(text);
      if (sha256 === doc.sha256) {
        writeSnapshot(source.id, doc.name, text);
        results.push({ ...base, status: 'unchanged', sha256 });
        continue;
      }
      const previous = readSnapshot(source.id, doc.name);
      results.push({ ...base, status: 'changed', sha256, text, ...(previous ? changedLines(previous, text) : {}) });
    }
  }
  return results;
}

function snapshotStore() {
  const dir = join(getCareerOpsRoot(), 'data/source-terms');
  const path = (id, name) => join(dir, `${id}-${name}.txt`);
  return {
    readSnapshot: (id, name) => (existsSync(path(id, name)) ? readFileSync(path(id, name), 'utf8') : null),
    writeSnapshot: (id, name, text) => { mkdirSync(dir, { recursive: true }); writeFileSync(path(id, name), text, 'utf8'); },
  };
}

const USAGE = `Usage: node watch-source-terms.mjs [--json] [--accept ID]

  (no flags)   check every source in data-static/source-terms.json
  --json       print the result as JSON
  --accept ID  after reading a change, record the new text as reviewed
  --help, -h   print this and exit

Exit: 0 unchanged, 1 something changed, 2 a page could not be read.`;

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const json = argv.includes('--json');
  const acceptAt = argv.indexOf('--accept');
  const accept = acceptAt >= 0 ? argv[acceptAt + 1] : null;
  const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
  if (acceptAt >= 0 && !registry.sources.some((s) => s.id === accept)) {
    console.error(`--accept needs a source id from the registry: ${registry.sources.map((s) => s.id).join(', ')}`);
    return 2;
  }

  const ctx = makeHttpCtx();
  const store = snapshotStore();
  const results = await checkSources(registry, {
    ...store,
    fetchText: (url) => ctx.fetchText(url, { redirect: 'error', headers: { 'user-agent': USER_AGENT }, timeoutMs: 30_000 }),
  });

  if (accept) {
    const mine = results.filter((r) => r.source === accept);
    if (mine.some((r) => r.status === 'unreachable')) {
      console.error('Not recorded: a page of this source could not be read.');
      return 2;
    }
    const source = registry.sources.find((s) => s.id === accept);
    for (const r of mine) {
      source.documents.find((d) => d.name === r.document).sha256 = r.sha256;
      if (r.text) store.writeSnapshot(r.source, r.document, r.text);
    }
    source.reviewed = new Date().toISOString().slice(0, 10);
    writeFileSync(REGISTRY_PATH, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
    console.log(`Recorded ${accept} as reviewed on ${source.reviewed}. Commit data-static/source-terms.json.`);
    return 0;
  }

  if (json) {
    console.log(JSON.stringify(results.map(({ text, ...r }) => r), null, 2));
  } else {
    for (const r of results) {
      const mark = { unchanged: '✅', changed: '⚠️ ', unreachable: '❔' }[r.status];
      console.log(`${mark} ${r.source} ${r.document}: ${r.status}${r.error ? ` (${r.error})` : ''}`);
      if (r.status !== 'changed') continue;
      console.log(`   read it: ${r.url}`);
      for (const l of r.removed ?? []) console.log(`   - ${l}`);
      for (const l of r.added ?? []) console.log(`   + ${l}`);
    }
    if (results.some((r) => r.status === 'changed')) {
      console.log('\nTerms changed. Read them before the next scan: docs/SOURCE_CREDITS.md → "When the terms change".');
    }
  }
  if (results.some((r) => r.status === 'changed')) return 1;
  return results.some((r) => r.status === 'unreachable') ? 2 : 0;
}

if (isMainModule(import.meta.url)) process.exitCode = await main(process.argv.slice(2));

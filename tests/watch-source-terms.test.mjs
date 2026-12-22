import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pass, fail, ROOT } from './helpers.mjs';
import { checkSources, hashText, pageText, REGISTRY_PATH } from '../watch-source-terms.mjs';

async function check(name, run) {
  try {
    await run();
    pass(name);
  } catch (error) {
    fail(`${name}: ${error.message}`);
  }
}

const page = (body, footer = 'build 1') => `<!doctype html><html><head><script>x</script></head><body><main class="a-${footer.length}"><h1>Terms</h1><p>${body}</p></main><footer>${footer}</footer></body></html>`;
const TERMS = `Without a plan, the API is for personal and non-commercial use. ${'More words. '.repeat(20)}`;
const registry = (sha256) => ({ sources: [{ id: 'x', documents: [{ name: 'terms', url: 'https://x.example/terms', sha256 }] }] });

await check('source terms: markup and footer changes are not a change of terms', () => {
  assert.equal(pageText(page(TERMS)), pageText(page(TERMS, 'build 2 with other text')));
});

await check('source terms: a changed clause is reported with the lines that moved', async () => {
  const reviewed = pageText(page(TERMS));
  const [same] = await checkSources(registry(hashText(reviewed)), { fetchText: async () => page(TERMS) });
  assert.equal(same.status, 'unchanged');
  const [moved] = await checkSources(registry(hashText(reviewed)), {
    fetchText: async () => page(`The API needs a paid plan. ${'More words. '.repeat(20)}`),
    readSnapshot: () => reviewed,
  });
  assert.equal(moved.status, 'changed');
  assert.ok(moved.removed.some((l) => l.includes('non-commercial')));
  assert.ok(moved.added.some((l) => l.includes('paid plan')));
});

await check('source terms: an error or empty page is unreachable, not new terms', async () => {
  const [empty] = await checkSources(registry('0'), { fetchText: async () => '<!doctype html><main></main>' });
  const [down] = await checkSources(registry('0'), { fetchText: async () => { throw new Error('HTTP 503'); } });
  assert.deepEqual([empty.status, down.status], ['unreachable', 'unreachable']);
});

await check('source terms: every registered source is credited in docs/SOURCE_CREDITS.md', () => {
  const credits = readFileSync(join(ROOT, 'docs/SOURCE_CREDITS.md'), 'utf8');
  const { sources } = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
  assert.ok(sources.length > 0);
  for (const s of sources) {
    for (const link of [s.site, s.repo, s.follow].filter(Boolean)) {
      assert.ok(credits.includes(link), `${s.id}: ${link} is not credited`);
    }
    for (const d of s.documents) assert.match(d.sha256, /^[0-9a-f]{64}$/, `${s.id} ${d.name} has no reviewed hash`);
  }
});

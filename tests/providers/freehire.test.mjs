import assert from 'node:assert/strict';
import { pass, fail } from '../helpers.mjs';
import freehire, { parseFreehireResponse } from '../../providers/freehire.mjs';
import { resolveAtsApi, JD_TEXT_API_ATS } from '../../liveness-api.mjs';

async function check(name, run) {
  try {
    await run();
    pass(name);
  } catch (error) {
    fail(`${name}: ${error.message}`);
  }
}

const item = (n, extra = {}) => ({
  title: `Engineer ${n}`,
  public_slug: `engineer-${n}`,
  company: 'Fixture',
  location: 'Argentina',
  work_mode: 'remote',
  apply_url: `https://freehire.me/api/v1/go/engineer-${n}?src=web`,
  ...extra,
});
const entry = { name: 'Fixture', provider: 'freehire', freehire: { searches: [{ countries: 'ar' }] } };
const noSleep = async () => {};

await check('freehire rows link the posting page, never the click-counting redirect', () => {
  const [job] = parseFreehireResponse({ data: [item(1, { posted_at: '2026-12-09T00:00:00Z', created_at: '2026-10-01T00:00:00Z', description: 'short teaser' })] });
  assert.equal(job.url, 'https://freehire.me/jobs/engineer-1');
  assert.equal(job.location, 'Argentina, Remote');
  assert.equal(job.postedAt, Date.parse('2026-10-01T00:00:00Z'), 'a restated posted_at does not make an old posting new');
  assert.equal(job.description, undefined, 'a teaser is not a JD');
});

await check('freehire drops closed rows and slugs that could leave the /jobs/ path', () => {
  const data = [item(1, { closed_at: '2026-12-01T00:00:00Z' }), item(2, { public_slug: '../api/v1/go/x' }), item(3)];
  assert.deepEqual(parseFreehireResponse({ data }).map((j) => j.title), ['Engineer 3']);
});

await check('freehire pages by offset, excludes whatjobs-ar and names itself', async () => {
  const calls = [];
  const jobs = await freehire.fetch(entry, {
    sleep: noSleep,
    fetchJson: async (url, options) => {
      calls.push({ url: new URL(url), options });
      return { data: calls.length === 1 ? Array.from({ length: 100 }, (_, i) => item(i)) : [item(100)] };
    },
  });
  assert.equal(jobs.length, 101);
  assert.deepEqual(calls.map((c) => c.url.searchParams.get('offset')), ['0', '100']);
  assert.deepEqual(calls[0].url.searchParams.getAll('source_exclude'), ['whatjobs-ar']);
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers['user-agent'], 'career-ops/freehire-provider');
});

await check('freehire marks a search cut short by max_pages', async () => {
  const jobs = await freehire.fetch({ ...entry, freehire: { searches: [{ countries: 'ar' }], max_pages: 1 } }, {
    sleep: noSleep,
    fetchJson: async () => ({ data: Array.from({ length: 100 }, (_, i) => item(i)) }),
  });
  assert.ok(jobs.truncated);
});

await check('freehire fails loudly when a filter is ignored or unknown', async () => {
  await assert.rejects(
    freehire.fetch(entry, { sleep: noSleep, fetchJson: async () => ({ data: [], meta: { ignored_params: [{ param: 'countries' }] } }) }),
    /ignored part of the search/,
  );
  await assert.rejects(freehire.fetch({ ...entry, freehire: { searches: [{ country: 'ar' }] } }, {}), /unknown search key/);
});

await check('freehire liveness and JD go through the API, never the posting page', async () => {
  const url = 'https://freehire.me/jobs/engineer-1';
  assert.equal(resolveAtsApi(url).apiUrl, 'https://freehire.me/api/v1/jobs/engineer-1');
  assert.equal(resolveAtsApi('https://freehire.me/api/v1/go/engineer-1'), null);
  assert.ok(JD_TEXT_API_ATS.has('freehire'));
  const { interpret } = resolveAtsApi(url);
  const answer = (status, data) => interpret({ status, json: async () => ({ data }) }, { slug: 'engineer-1' });
  assert.equal((await answer(200, { public_slug: 'engineer-1', closed_at: null })).result, 'active');
  assert.equal((await answer(200, { public_slug: 'engineer-1', closed_at: '2026-12-01T00:00:00Z' })).result, 'expired');
  assert.equal((await answer(200, { public_slug: 'other' })).result, 'uncertain');
  assert.equal((await answer(404)).result, 'uncertain');
});

// @ts-check
/** @typedef {import('./_types.js').Provider} Provider */

// freehire.me provider: public jobs API, no key. Target list: `job_boards:`.
//
// FORK-ONLY. freehire is a meta-aggregator, which CONTRIBUTING.md → Source
// Indexing Policy rule 5 keeps out of upstream. It is opt-in here: nothing
// reads it unless portals.yml names `provider: freehire`.
//
// Terms (https://freehire.me/terms, dated 2026-10-28, read 2026-12-10): without
// a plan the API is "for personal and non-commercial use — your own job search,
// research, or a tool you run for yourself". Showing the postings in a product
// or service offered to others needs a paid plan. Do not enable it on an install
// that serves anyone but its own user.
//
// Job.url is the freehire posting page, NOT `apply_url`: that one is a click
// counter under /api/v1/go/, which robots.txt disallows for bots, and the
// employer's own link is a paid field. So every row is an aggregator listing and
// must be confirmed at the employer (AGENTS.md → Aggregator Listings).
//
// Config:
//   - name: freehire
//     provider: freehire
//     freehire:
//       searches:              # each: any of countries, regions, work_mode,
//         - { countries: ar }  # countries_exclude, category, q, is_tech, seniority
//       open_within_days: 7    # first seen by freehire (their posted_at can be restated)
//       max_pages: 30          # per search, 100 postings a page
//       exclude_sources: [whatjobs-ar]

import { fetchJsonWithRetry, sleep } from './_http.mjs';
import { markTruncated } from '../lib/board-truncation.mjs';

const API_URL = 'https://freehire.me/api/v1/agent/jobs/search';
const PAGE_SIZE = 100;
const MAX_OFFSET = 10_000; // the API refuses offset + limit above this
const DEFAULT_MAX_PAGES = 30;
const DEFAULT_OPEN_DAYS = 7;
const INTER_PAGE_DELAY_MS = 250; // guest budget is 300 requests/minute
// Titles and descriptions from this source were seen crossed with other postings.
const DEFAULT_EXCLUDED_SOURCES = ['whatjobs-ar'];
// Shorter than this is a source's teaser, which content_filter must not read as a JD.
const MIN_DESCRIPTION_CHARS = 500;
// Names the project, as freehire asks. Deliberately no URL or user identifier.
const USER_AGENT = 'career-ops/freehire-provider';
const SEARCH_KEYS = ['countries', 'countries_exclude', 'regions', 'work_mode', 'category', 'q', 'is_tech', 'seniority'];

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** Build one page URL. Throws on a search key the provider does not pass through. */
export function buildFreehireUrl(search, { openDays, excludeSources, offset }) {
  const url = new URL(API_URL);
  for (const [key, value] of Object.entries(search ?? {})) {
    if (!SEARCH_KEYS.includes(key)) throw new Error(`freehire: unknown search key "${key}" (known: ${SEARCH_KEYS.join(', ')})`);
    for (const v of [value].flat()) url.searchParams.append(key, String(v));
  }
  url.searchParams.set('open_within_days', String(openDays));
  for (const s of excludeSources) url.searchParams.append('source_exclude', s);
  url.searchParams.set('description_format', 'text');
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('offset', String(offset));
  return url.href;
}

/** Map one API response to Jobs. Exported for unit tests. */
export function parseFreehireResponse(json) {
  if (!json || !Array.isArray(json.data)) return [];
  const jobs = [];
  for (const item of json.data) {
    const title = text(item?.title);
    const slug = text(item?.public_slug);
    if (!title || !/^[a-z0-9-]+$/i.test(slug) || item.closed_at) continue;

    const place = text(item.location);
    const location = item.work_mode === 'remote' && !/remote|remoto/i.test(place)
      ? [place, 'Remote'].filter(Boolean).join(', ')
      : place;
    // posted_at is restated on some boards each crawl; it cannot be later than first sight.
    const dates = [item.posted_at, item.created_at].map(Date.parse).filter(Number.isFinite);

    /** @type {import('./_types.js').Job} */
    const job = {
      title,
      url: `https://freehire.me/jobs/${slug}`,
      company: text(item.company),
      location,
    };
    if (dates.length) job.postedAt = Math.min(...dates);
    const description = text(item.description);
    if (description.length >= MIN_DESCRIPTION_CHARS) job.description = description;
    jobs.push(job);
  }
  return jobs;
}

/** @type {Provider} */
export default {
  id: 'freehire',

  detect(entry) {
    return entry?.provider === 'freehire' ? { url: API_URL } : null;
  },

  async fetch(entry, ctx) {
    const config = entry.freehire ?? {};
    const searches = Array.isArray(config.searches) ? config.searches : [];
    if (!searches.length) throw new Error('freehire: set freehire.searches (e.g. [{ countries: ar }])');
    const openDays = Number.isInteger(config.open_within_days) && config.open_within_days > 0
      ? config.open_within_days : DEFAULT_OPEN_DAYS;
    const excludeSources = Array.isArray(config.exclude_sources) ? config.exclude_sources : DEFAULT_EXCLUDED_SOURCES;
    const maxPages = Math.min(
      Number.isInteger(config.max_pages) && config.max_pages > 0 ? config.max_pages : DEFAULT_MAX_PAGES,
      MAX_OFFSET / PAGE_SIZE,
    );
    const probeCap = Number.isInteger(ctx.maxPages) && ctx.maxPages > 0 ? ctx.maxPages : Infinity;

    // Credit the source wherever it is used (docs/SOURCE_CREDITS.md).
    if (probeCap === Infinity) console.error('freehire: postings from https://freehire.me (open source: https://github.com/strelov1/freehire)');

    const byUrl = new Map();
    let truncated = false;
    let requests = 0;
    for (const search of searches) {
      for (let page = 0; ; page++) {
        if (requests >= probeCap) return [...byUrl.values()];
        if (page >= maxPages) { truncated = true; break; }
        if (requests > 0) await sleep(INTER_PAGE_DELAY_MS, ctx);
        const url = buildFreehireUrl(search, { openDays, excludeSources, offset: page * PAGE_SIZE });
        requests++;
        const json = await fetchJsonWithRetry(
          ctx,
          url,
          { redirect: 'error', headers: { 'user-agent': USER_AGENT }, timeoutMs: 30_000 },
          probeCap === Infinity ? {} : { retries: 0 },
        );
        if (!json || !Array.isArray(json.data)) throw new Error('freehire: unexpected API response - expected { data: [...] }');
        // The API drops a filter it does not know and answers with the whole catalogue.
        const ignored = json.meta?.ignored_params ?? json.meta?.ignored_values;
        if (ignored) throw new Error(`freehire: the API ignored part of the search: ${JSON.stringify(ignored)}`);
        for (const job of parseFreehireResponse(json)) byUrl.set(job.url, job);
        if (json.data.length < PAGE_SIZE) break;
      }
    }

    const jobs = [...byUrl.values()];
    if (truncated) {
      console.error(`⚠️  freehire: ${entry.name || 'freehire'} truncated at max_pages=${maxPages} (${jobs.length} jobs)`);
      markTruncated(jobs, 'page-cap', { fetched: jobs.length });
    }
    return jobs;
  },
};

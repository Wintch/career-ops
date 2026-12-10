# Fork notes

## Purpose

This fork of career-ops is a general job-search tool for people who do not live in
the markets upstream was built around. Its first user searches from Argentina, so
the work so far centres on Latin America, and the goal is the same for any country:
find the employers that hire where the candidate is, and the ones that hire from
abroad.

What the fork adds on top of upstream:

- **Sources.** Providers and scanners for regional and niche boards (Computrabajo,
  Bumeran and ZonaJobs, Djinni, games and streaming boards, Mercor),
  each one only if it passes the Source Indexing Policy. Boards that do not are
  recorded, with the reason, in `docs/SUPPORTED_JOB_BOARDS.md` ("Evaluated, not supported").
- **Employers.** Example sections in `templates/portals.example.yml` for employers
  that hire a remote candidate from the country (remote-LatAm firms, nearshore
  agencies, remote-first companies) and for local employers.
- **Tooling for a daily check.** `scheduled-chain.mjs`, `prescreen-location.mjs`
  and the field notes in `docs/JOB_SITE_NOTES.md`.

Catalog tags (2026-11-05): every tracked company in `templates/portals.example.yml`
carries `tags: {regions, sectors, remote}`, and `select-portals.mjs` turns a person's
country and field into an additive edit of their own `portals.yml` (see `docs/SCRIPTS.md`).
A new employer needs its tags when it is added; `node select-portals.mjs --list-tags`
shows the vocabulary in use, and a test fails if a catalog entry has none. Adding a country
means adding employers tagged with its code (`br`, `mx`, ...) plus the group (`latam`).
The roles a person keeps come from `templates/role-families.yml` (`select-portals.mjs --roles`),
so a new kind of work needs a family there as well as employers tagged with its sector.

Shared fetch (2026-11-05): `docs/SHARED_FETCH.md` describes one fetcher that reads each job
site once and keeps the responses, and scans that only parse them (`CAREER_OPS_HTTP_CACHE_DIR`,
`..._ONLY`, `..._STORE_NO_STORE`, `union-portals.mjs`). Measured: a reader scan makes 0 requests
and takes seconds. Workday's `no-store` is why the biggest board costs 559 requests per person
without it; keeping it is the operator's call.

Postings pool (2026-11-05): `scan-ats-full.mjs --pool <dir>` records every posting a sweep reads and
`pool-derive.mjs` builds a person's list from it without the network (`docs/SHARED_FETCH.md`). The
sweep's 2 h 37 min is mostly the DNS cap of 400 lookups a minute; 4.2 times faster without it on a slice.

Rule for adding an employer: it has local hiring, or at least one open posting that
names the candidate's country, its region or "worldwide remote". The evidence goes in
the entry's `notes`. A board that only lists US or EU roles is left out, because
every extra board adds to the time of each scan.

What the fork does not do: it never applies for anyone (drafts stop before Submit),
it does not run scheduled scans on its own, and nothing personal lives in git. CV,
profile, `portals.yml`, `data/`, `reports/` and `output/` stay in the gitignored
user layer (see `DATA_CONTRACT.md`).

This file is the fork's own bookkeeping, kept on `local/fork-notes` and never meant
for upstream.

> **State since 2026-11-04:** the topic branches described below were collapsed
> locally; only `integration` and `main` exist in the working copy, and fixes now go
> straight to `integration`. The remote topic branches on the fork are older copies
> and do not carry later fixes. The branch table and the resync recipe describe the
> model they were built under.

## Branch model

One branch per unit of review, based on `origin/main`, each one PR-able on its own.
Geography goes in template sections and docs, never in branch names. A region
branch turned into a catch-all once (`feat/latam-sources`); that is what this
model avoids.

| Prefix | Meaning |
| --- | --- |
| `feat/<x>` | A source, provider or feature that could go upstream |
| `fix/<x>` | A bug fix that could go upstream |
| `docs/<x>` | Documentation that could go upstream |
| `local/<x>` | Fork-only additions, not meant for upstream |

`integration` is `origin/main` plus a `--no-ff` merge of every topic branch. It is
the branch that runs locally and that the Hermes deployment syncs. Never edit it by
hand: change the topic branch, then merge it in again or rebuild `integration`.
The only commits made straight on `integration` are the ones no topic branch can
hold: a fix to a merge resolution, or removing a file that only `integration`
carries. Each one is listed under "Commits made on integration" below.

`fork/main` mirrors `origin/main`; push it at every resync (it lags otherwise).

### Current branches (2026-10-12)

| Branch | Content |
| --- | --- |
| `feat/plata-portal` | Plata (Mexico fintech) in the example tracked companies |
| `feat/computrabajo-provider` | Computrabajo provider, one site per Latin American country |
| `feat/navent-scanner` | `scan-navent.mjs`, Playwright scanner for Bumeran and ZonaJobs |
| `feat/argentina-portals-example` | Argentina job portals in the example config |
| `feat/contacto-public-post` | Public "looking for work" post variant of `contacto` |
| `feat/watch-mode` | `watch` mode, a company watchlist |
| `feat/yc-hn-jobs` | `yc-jobs` and `hackernews-jobs` providers, `--hiring-only` for YC seeds |
| `feat/games-boards` | Games-industry boards (Remote Game Jobs, Work With Indies, Games Jobs Direct) |
| `feat/artstation-provider` | ArtStation Jobs provider, from the public JSON feed (carries remote and relocation flags) |
| `feat/gamesworkshop-provider` | Games Workshop careers provider |
| `feat/scan-title-overrides` | `scan.mjs` applies `title_filter_overrides` to tracked companies |
| `feat/djinni-provider` | Djinni provider (Ukraine IT) |
| `feat/softserve-provider` | SoftServe careers provider |
| `feat/streaming-infra-employers` | Streaming/video and cloud-native employers in the example config |
| `feat/latam-employers` | Latin America tech employers and LatAm VC boards in the example config |
| `fix/workday-bare-locale` | Workday careers URLs with a bare locale (`/es/`, `/pt/`) |
| `docs/hermes` | Running career-ops under Hermes in per-person containers |
| `docs/openqube-latam` | Points `deep` and `oferta` at openqube.io for LatAm employers |
| `docs/ukraine-sources-evaluated` | Ukrainian and Russian boards evaluated and not supported |
| `docs/sources-evaluated-2026-10` | The 2026-10-11 survey's unsupported boards (stacked on `docs/ukraine-sources-evaluated`) |
| `docs/job-site-handling` | Generic notes on how each kind of job site behaves (ATS APIs, Workday, iCIMS, Get on Board, Djinni, LATAM aggregators) and the working concepts of the funnel |
| `feat/djinni-liveness` | `check-liveness.mjs` rung for Djinni: reads the posting page (JobPosting + validThrough, or the 'no longer active' notice) so Djinni leads stop coming back `uncertain` (based on `090f787e`; rebase at the next resync) |
| `feat/hibob-provider` | HiBob career-site ATS adapter (`<tenant>.careers.hibob.com/api/job-ad` with the public `companyIdentifier` header; whole board in one call). Measured on five tenants, one an Argentine fintech with 18 postings (based on `090f787e`) |
| `local/fork-notes` | This file |

Rebased cleanly onto current `origin/main` on 2026-10-23 (see "Watching upstream" log):
`feat/plata-portal` (`587a57df`), `feat/argentina-portals-example` (`7f69fa4b`),
`feat/contacto-public-post` (`a8852b9a`), `feat/games-boards` (`49e93c29` — its three
providers, Remote Game Jobs/Work With Indies/Games Jobs Direct, no longer exist
upstream at all, so the rebase replayed clean with nothing to conflict against). Not
merged into `integration`; that still runs the pre-rebase content via the 2026-10-11/12
reorg history. All other topic branches below are still on their original (stale) base.

Retired on 2026-10-11 and deleted from the fork, kept only as local branches:
`feat/latam-sources` (the pre-split catch-all), `personalized`,
`fix/gitignore-agent-inbox` (upstream already ignores `data/agent-inbox.md`). The
local-only `backup/pre-reorg-2026-10-11` holds the state before the split.

Dropped on 2026-10-12 after the code review, deleted from the fork and kept only as
local branches: `feat/alternativateatral-provider` (its listing names no employer,
so it fails rule 1) and `local/art-boards-scan` (it read two boards that refuse the
declared client through a browser User-Agent, with no `robots.txt` check). The
local `integration-pre-rebuild-20261012` holds `integration` as it was before.
What `local/art-boards-scan` read is now covered without a browser User-Agent: ArtStation and
Games Workshop have their own providers, the publishers use `title_filter_overrides` on tracked
companies, and the games boards were already providers. A copy of the scanner, with
`notify-new.py`, came back straight onto `integration` on 2026-10-23 (`4ac95763`) and was
removed again on 2026-11-02 (`623d7613`), once nothing was calling either file.

### Resyncing with upstream

1. `git fetch origin`.
2. Rebase each topic branch onto `origin/main` in a separate worktree, so the main
   checkout and its ignored data stay where they are.
3. Rebuild `integration` from `origin/main` with a `--no-ff` merge per topic, in
   the order of the table above (`docs/sources-evaluated-2026-10` after
   `docs/ukraine-sources-evaluated`). Several branches add stanzas at the same spot
   in `templates/portals.example.yml` and rows in `docs/SUPPORTED_JOB_BOARDS.md`;
   those conflicts resolve by keeping both sides.
4. Run the full `node test-all.mjs` on `integration`.
5. Stage files by name and check that nothing personal is staged before any push.
6. Push the topic branches, `fork/main`, and `integration` with
   `--force-with-lease` (a rebuild rewrites it).

## Watching upstream

Check upstream (career-ops-hq) at least weekly; it moves fast (81 commits on `main` in the day before the first check).

```bash
git fetch origin --tags
git log --format='%h %ad %s' --date=short integration..origin/main | head -40    # what is new
git merge-tree --write-tree --name-only integration origin/main | tail -15       # would a merge conflict?
node update-system.mjs check                                                      # published release only
git show origin/release-please--branches--main:CHANGELOG.md | head -40            # next release notes
```

Resync only when a release lands or a fix is wanted: follow the rebuild steps above (rebase topics in a separate worktree, rebuild `integration`, `node test-all.mjs`, confirm before any push).

| Checked | Upstream main | Release | Notes |
| --- | --- | --- | --- |
| 2026-10-22 | merged into `integration` | v1.37.0 | Merged clean (kept both sides on a few doc/test conflicts). `scan-navent.mjs` now reads YAML via `lib/yaml-document.mjs` (upstream #5464) — carry that into `feat/navent-scanner` on its next rebase. |
| 2026-10-23 | v1.38.0 applied via `update-system.mjs apply --confirm` | v1.38.0 | **Kept the fork's `providers/computrabajo.mjs`** — upstream's rewrite is incompatible with the real `portals.yml` entry's `searchKeywords`/`max_pages` shape; swapping it would silently break that board. `scan-ats-full.mjs` merged (upstream's timeout fix + fork-only `--hiring-only`). All tests green. |
| 2026-10-23 | — | — | Tried the full topic-branch rebuild; most `feat/*`/`fix/*` branches aren't cleanly based on `origin/main` (they were cut from old `integration` merge history), so an ordinary rebase replays dozens of unrelated commits. Only 4 branches rebased clean (noted in the branch table above). **`integration` was not rebuilt** — still at the v1.38.0 commit above. Next attempt: check branch ancestry first; anything that fails needs its unique commits extracted onto a fresh base before rebasing is useful. |
| 2026-11-01 | `6825dc60` (164 ahead of the 2026-10-27 sync base `82d20c85`), merged into `integration` as `2afaf0ea` | still v1.38.0 | Merged after the 2026-11-01 docs/portals branches. Four both-sides conflicts, all kept both: `docs/SUPPORTED_JOB_BOARDS.md` (Bumeran/ZonaJobs + upstream's Bulldogjob), `templates/portals.example.yml` (hibob + upstream's deel stanzas; upstream's own LatAm employer section + `feat/latam-employers`), `liveness-api.mjs` (our `djinni` entry + upstream's `ultipro`, as two separate objects), `tests/providers/url-encoding-surrogate.test.mjs` (sorted union). Upstream's new plugin directories copy `.agents/skills/career-ops/SKILL.md` and test it byte for byte, so the fork's `watch` router line needed `572a6254` on `integration`. **Carry `572a6254` into `feat/watch-mode` when it is next rebased.** Full suite: 19833 passed, 0 failed. Worth using: `deel` provider (jobs.deel.com tenants), scan years-of-experience filter read from the JD (#6154), `keyword-match` against a posting URL (#6191), oferta role-clarity check (#6095), invite-match pre-interview email (#6100), batch `--mode match` (#5404), privacy guard for the non-Claude LLM runners (#5571). |

## Known-fixed boards (2026-10-23)

Found by a full `verify-portals.mjs` sweep; all confirmed live after the fix, 0 unresolved across 290 entries.

- `Computrabajo — Argentina`: provider caps at 8 `searchKeywords`, entry had 13 → threw every run. Split into two entries.
- `Templafy`: Greenhouse → Teamtailor (`templafy.teamtailor.com`).
- `Runway`: Greenhouse → Ashby, also domain change (`runwayml.com` → `runway.com`) → `jobs.ashbyhq.com/runway-ml`.
- `Hightouch`: Greenhouse → Ashby (`jobs.ashbyhq.com/hightouch`).
- `Wayve`: Greenhouse → Ashby (`jobs.ashbyhq.com/wayve`).
- `Sanctuary AI`: Lever → Kula.ai (`careers.kula.ai/sanctuary-ai`); no Kula provider yet, left on `scan_method: websearch`.
- `Ada`: stale Greenhouse slug `ada` → `ada18`.
- `Lindy`: never on Ashby (misleading 200 from the SPA shell on any path); real board is Teamtailor (`careers.lindy.ai`).
- `Clarity AI`: Greenhouse board dead (404 on every domain, broken on their own site too), no replacement ATS found — disabled.
- `Agentic Engineering Jobs`: their own API 500s on every request — disabled, recheck later.

## Source backlog

From a survey of about 160 sources on 2026-10-11. Every probe used the scanner's
own client and User-Agent from an Argentine network. Boards that failed the Source
Indexing Policy are recorded in `docs/SUPPORTED_JOB_BOARDS.md` under "Evaluated, not
supported".

### Considered and not built (2026-10-20)

- **Upwork, Fiverr:** freelancers pay to apply (Upwork Connects), Upwork's job search needs an approved OAuth app, and no official Fiverr buyer-request API was found. They fail rule 1 of the Source Indexing Policy or need a third-party account, so they stay manual (see `docs/JOB_SITE_NOTES.md`).
- **Darwinbox (2026-10-20):** the careers app is a JS shell; its job-list calls (`POST /ms/candidateapi/job/alljobs`) answer a Cloudflare WAF 403 to the scanner's client on every real tenant measured, so a provider would need browser-minted cookies or tokens. Ruled out by the provider guide; revisit only if a no-auth path appears.
- **Workana:** answers the scanner with a Cloudflare 403 (probed 2026-10-11, see `docs/SUPPORTED_JOB_BOARDS.md`); terms not reviewed. **Reddit job subreddits and modding forums:** not built; their posts are requests from individuals rather than identifiable employers (rule 1), and their terms and robots were not checked.

### Considered and not built (2026-11-01)

A no-account sweep of remote and regional platforms; the reasons are in `docs/SUPPORTED_JOB_BOARDS.md` ("Evaluated, not supported", rows dated 2026-11-01) and the handling notes in `docs/JOB_SITE_NOTES.md`.

- **Remote Rocketship:** aggregator, so not a provider. It is the best *employer-discovery* feed found so far: its server-rendered `__NEXT_DATA__` carries each posting's employer ATS URL, which is how the 61 remote-LatAm employers in `templates/portals.example.yml` were found (branch `feat/latam-employers`). Re-run that discovery by hand every few weeks; `robots.txt` disallows `/api`.
- **DailyRemote, JustRemote, Remote.co, GameJobs.co, InGameJob:** aggregators (rule 5); DailyRemote also hides the employer.
- **Hitmarker:** client-rendered listing (browser only).
- **Habr Career:** readable (RSS/JSON) but useless outside Russia; build only if a Russia-based user asks.
- **Telegram job channels/bots:** documented only; the `telegram-channel` provider stays opt-in.
- **Deel job boards** (`jobs.deel.com/<slug>`): upstream shipped a `deel` provider in this sync (#6189). Many remote-LatAm employers post there; worth a discovery pass to add tenants. Discovery pass done 2026-11-01: Deel has no tenant directory, but a WebSearch restricted to `jobs.deel.com` (with infra keywords) surfaces about 25 tenants. Only one had an infra role open to LatAm (IT Tech Hub, a staffing firm whose board slug is a UUID); it went into the `feat/latam-employers` example section. Slugs are case-sensitive (`Range` works, `range` does not).

### Built and considered (2026-11-02)

- **Mercor** (`feat/mercor-provider`, provider `mercor`): `work.mercor.com/explore` server-renders the whole public inventory (about 316 contracts) in one `__NEXT_DATA__` blob, with eligible countries, pay and dates; `robots.txt` allows it. It ships disabled in the example config. For upstream it still needs a `docs/SOURCE_INDEXING_LOG.md` entry and probably a source proposal: it is a talent marketplace, and applying needs a Mercor account.
- **AI-training and contract platforms**, probed 2026-11-02 with a plain client after reading `robots.txt`:
  - Invisible Technologies (Greenhouse board `agency`, about 830 postings, some marked Argentina or LATAM/worldwide remote), Turing (Greenhouse `turing`) and Toloka (Greenhouse `toloka`) need no code; they are ordinary `tracked_companies` entries.
  - Alignerr exposes only the first 60 of about 5,600 listings.
  - DataAnnotation and Mindrift publish evergreen category pages, with nothing to diff.
  - Handshake AI's contractor reqs are US PhD roles.
  - Appen, Welocalize and HumanSignal have no technical roles for this region.
  - Braintrust and Contra are client-rendered; Toptal and Gun.io sit behind Cloudflare; A.Team returns 404.
  - micro1, Outlier, Revelo and Snorkel have no public listings.
  - web3.career has JSON-LD on every page, but its "Anywhere" location tag is boilerplate.
- **Remote Rocketship** is still not a provider, for the reason above. Reading page 1 of a few `/country/<c>/jobs/<title>/` pages is within `robots.txt`, and the research pass rated it the next thing worth building. It would be an aggregator provider that emits employer ATS URLs, so it needs a source proposal first.
- **`scheduled-chain.mjs`** (`feat/scheduled-chain`): one command for an external scheduler. Asked for by the bridgeai deployment, which schedules the scans at off-peak hours.

### Commits made on integration

| Commit | What | Where it went |
| --- | --- | --- |
| `4ac95763` | `art-boards-scan.mjs` and `notify-new.py` | Removed in `623d7613` |
| `760e8779`, `08eeb474` | EntertainmentCareers.net provider and its manifest entry | Moved to `feat/entertainmentcareers-provider` (2026-11-02) |
| `23afd799` | `docs/applicant-privacy/disney.md` | Moved to `docs/applicant-privacy` (2026-11-02) |
| `572a6254` | Plugin-directory SKILL.md copies synced with the router | Carry into `feat/watch-mode` when it is offered upstream |
| `623d7613` | Removal of the two scripts above | Stays: no topic branch can hold a removal of an integration-only file |
| `8cf5fbfd` | Cherry-pick of the ArtStation unsupported-row fix from `feat/games-boards` | That branch never merges into `integration` (its content landed another way, and it conflicts in the example config), so only the fix was carried over |

### Fork review (2026-11-02)

A four-axis review of everything the fork adds (code, privacy, upstream overlap, docs), with every finding re-checked by a second reviewer. The fixes went to the owning topic branches. Fixed:

- EntertainmentCareers throws when every keyword fails and drops cards with no employer.
- `scan-navent.mjs` honours `data/blacklist.md`.
- `scan.mjs` hands `title_filter_overrides` to Workday's placeholder pre-filter.
- The duplicate Chainguard example is gone.
- `docs/JOB_SITE_NOTES.md` is generic again, with no account history.
- The ArtStation, Bulldogjob and YC rows agree with their providers.
- The Disney consent note no longer points at one application.
- The watch mode's cross-reference is accurate.

Still open:

- **Branches whose content is already in `integration`:** `feat/argentina-portals-example`, `feat/plata-portal`, `feat/contacto-public-post` and `feat/games-boards`. Keep them as PR sources; they merge cleanly into `origin/main`.
- **Branches to drop:**
  - `fix/gitignore-agent-inbox`: upstream already ignores the file.
  - `personalized` and `feat/latam-sources`: superseded catch-alls.
  - `local/art-boards-scan`: superseded.
  - `feat/alternativateatral-provider`: fails rule 1.
- **Backups:** `backup-pre-rebuild-20261023`, `backup-pre-update-1.37.0-*` and `integration-pre-sync-*` are ancestors of `integration`, so they can be pruned. `integration-pre-rebuild-20261012` and `backup/pre-reorg-2026-10-11` hold commits found nowhere else.
- **Closest to an upstream PR:**
  - `feat/mercor-provider`, after a `SOURCE_INDEXING_LOG` entry.
  - `feat/games-boards`, `feat/plata-portal`, `feat/argentina-portals-example` and the `docs/*` branches.
  - `fix/workday-bare-locale`, after a rebase.
- **Need a rebase first:** the rest have mechanical conflicts, or carry dozens of unrelated commits that call for a cherry-pick.
- **Board-type providers missing a `docs/SOURCE_INDEXING_LOG.md` entry:** djinni, gamesjobsdirect, remotegamejobs, workwithindies, artstation, hackernews-jobs, entertainmentcareers, mercor and computrabajo. Upstream keeps one for every listed source, and each provider needs one before it is offered upstream.
- **`computrabajo`** replaces upstream's provider under the same id, with a different config shape (`searchKeywords`). Upstream's `SOURCE_INDEXING_LOG` entry and its Computrabajo Colombia example describe the old shape. Settle this before offering it.
- **Old commits on the public fork branches** still contain the deployment notes that were removed from `docs/HERMES.md`, and every commit carries the author's e-mail. Removing either means rewriting public history, which is the owner's call.

### To build, in priority order

| Source | Region | Access path measured | Effort | Notes |
| --- | --- | --- | --- | --- |
| SwissDevJobs + GermanTechJobs | CH / DE | `/api/jobsLight` on both hosts (whole inventory in one call) | S | Keep GermanTechJobs to `isPartner:false`: 810 of 901 are partner backfill. Whether that is enough under rule 5 is a maintainer question |
| Prospective career-center | Switzerland | `ohws.prospective.ch/public/v1/medium/1000624/jobs` | S | Behind jobs.admin.ch; the same vendor also serves Swisscom, SRG and others |
| jobs.ch + jobup.ch (JobCloud) | Switzerland | `/en/vacancies/?term=&page=N` (JSON-LD list) | S-M | One provider, two hosts |
| CV.ee / CV.lv / CVonline.lt | Baltics | `/api/v1/vacancy-search-service/search` | S | One provider, three hosts; sort by date because of promoted listings |
| Remotar | Brazil, remote | `api.remotar.com.br/jobs?page=N&search=` | S-M | 11,135 jobs, links to the employer's ATS; confirm it is not an aggregator under rule 5 |
| Japan Dev | Japan | `/jobs?page=N` (HTML; detail pages have JSON-LD) | M | Flags "Residents Only" and "Japanese Required" |
| Finn.no | Norway | `/job/search?q=` (embedded JSON) | M | Paid placements change the order, so read every page |
| NAV arbeidsplassen | Norway | `/stillinger?q=&v=6` (HTML) | S-M | Many listings are re-published from Finn |

Next:

- Europe: karriere.at, ITJobs.pt (1 s crawl delay), dev.bg, Berlin Startup
  Jobs (RSS), Infostud, kariyer.net, staff.am, jobs.ge (5 s crawl delay),
  BestJobs.eu, MojPosao.hr.
- Public services: UN Careers (`careers.un.org` JSON), NHS Jobs, CBOP Poland (keyword
  filter format still unknown), service.bund.de RSS (30 s crawl delay), HZZ Croatia
  RSS, Argentina Portal Empleo (tiny).
- Latin America: GeekHunter, Hireline, Chiletrabajos, Programathor, Vagas.com.br, and
  five more Navent sites (Laborum, Konzerta,
  Multitrabajos, Bumeran PE and MX) to add to `scan-navent.mjs` `SITES`, which has
  only Bumeran and ZonaJobs today; their search API is not yet tested.
- Niche: Golangprojects (RSS), GitJobs (CNCF, 19 jobs).
- New ATS adapters: HiBob done (`feat/hibob-provider`); Darwinbox blocked (see "Considered and not built").

### Waiting on a maintainer decision

These pass the technical checks but raise a policy question, so they belong in an
upstream issue before any code.

- **robota.ua**: `api.rabota.ua` is open, but the site's own `robots.txt` sits behind
  a challenge and cannot be read.
- **EURES**: a clean API, but it re-publishes national employment services (rule 5)
  and many postings have no employer.
- **relocate.me**: applying needs a free account, and a paid partner listing is in the
  feed.
- **NAV feed API**: needs the token NAV publishes openly.
- **HelloWorld.rs**: its footer forbids reusing content without permission.
- **Reed**: mostly agency listings with the employer hidden.
- **Elempleo**: about half the listings are "Empresa confidencial".
- **Strider**: attribution not confirmed.
- **DevOpsJobs.io**: applying goes through a registration page, and no employer URL is
  given.
- **Impactpool**: curated aggregator with a paid premium tier.
- **Latvia NVA open data**: the employer appears only as a registration number.
- **IamExpat, StartupJobs.cz**: the employer appears only on detail pages.
- **ProductionBase, StaffMeUp**: subscription or weak attribution.

Stopped by this fork's own rules, recorded in "Evaluated, not supported": Catho and
Trabajando (paid candidate tiers), BroadcastJobs.com and Youthall (`robots.txt`
names Claude's crawler). EPAM was on this list for its `robots.txt` too; upstream
rewrote rule 6 on 2026-11-08 (`robots.txt` is no longer a gate), so EPAM now has a
provider (`providers/epam.mjs`) and BroadcastJobs.com and Youthall can be revisited the same way.

### Needs an API key

USAJOBS, France Travail, ReliefWeb, Job Market Finland, Korea Work24, Japan Hello
Work, InfoJobs Spain. Each is also recorded in "Evaluated, not supported".

### Re-measure from another network

These timed out or failed TLS from Argentina, which says nothing about the source:
Hipo.ro, Profession.hu, Naukrigulf, Workforce Australia, TVJobs, SMPTE careers, Spain
Empléate, Peru, New Zealand jobs.govt.nz, Slovenia ESS, Brazil Emprega Brasil,
Colombia SPE, Uruguay Vía Trabajo.

Not finished: JobsIreland (search endpoint not found), Chile BNE (its JSON endpoint
answered 500), Estonia Töötukassa, Coodesh, Next Level Jobs, CV Market LT,
EuropeLanguageJobs.

### Employers not covered by a supported ATS

Globant (custom site), BairesDev (Cloudflare
challenge, even on `robots.txt`), Akamai (careers link not found), Synamedia
(Darwinbox), and Brightcove, Vimeo, Wowza, Haivision, Daily, Agora, Vidyard, Evertz,
Ross, Telestream and Globo (no supported ATS link found).

### Disclosures

- EPAM got two requests (`/api/jobs/v2/search/careers` and `/en/jobs?query=…`) before
  its `robots.txt` was read; that file disallows both. Nothing more was sent. (Under
  rule 6 as rewritten on 2026-11-08 that is no longer a stop; the `epam` provider reads
  the same API.)
- UK Find a job got one request with a browser User-Agent, only to show that its 503
  depends on the User-Agent. No content was read with it.

## Argentine employers without a readable board (checked 2026-11-05)

Searched for the board of each employer below. None could be added; recheck every few months.

| Employer | Finding |
| --- | --- |
| Baufest | Avature tenant at `baufest.avature.net/jobs`; the `avature` provider expects `/careers/SearchJobs` and fails on this markup ("listing markup changed"). Entry kept disabled in the user's `portals.yml`. A provider fix would unlock it. |
| Pomelo | The careers page (`pomelo.la/empresa/trabaja-con-nosotros`) links to no known ATS host; third-party aggregators carry its postings. |
| Lemon Cash | `lemon.me/careers` loads its vacancies dynamically ("0 vacantes abiertas" in the static HTML) and links a talent pool, not a board. |
| Naranja X | Announces searches on LinkedIn; its site answered HTTP 500 to a plain fetch. |
| Wolox | Part of Accenture since 2021; its postings are on Accenture's board. |
| Mercado Pago | Posts on the Mercado Libre board, already tracked. |
| Belo, Ripio, Buenbit, Zemoga, Intraway, Nubi, Digital House, Technisys, Clarín, OLX | No supported ATS found, or the board that `discover-ats.mjs` matched lists 0 postings and is probably another company's tenant. |

Added the same day, with the reason in each entry's `notes`: Globant (the legacy jobs2web host, partial coverage), Santander Tecnologia (Workday), Banco Galicia (SuccessFactors RMK) and Making Sense (HiringRoom `/portal/jobs`).

## Where things stand (2026-11-05)

Built and pushed to `fork/integration` (suite 20783 passing, 0 failing):

| Piece | Where | Note |
| --- | --- | --- |
| Tagged employer catalog | `templates/portals.example.yml` | 288 entries carry `tags: {regions, sectors, remote}`; Brazil has only 7, so the next country is mostly loading employers |
| Employer and role selection | `select-portals.mjs`, `templates/role-families.yml` | additive by default, never deletes, keeps a `.bak`; 13 role families, English and Spanish |
| Run timings | `scheduled-chain.mjs` writes `data/run-timings.tsv` | one row per chain run; the 2026-11-05 baseline is seeded; since 2026-12-01 each row also carries the work behind the seconds (scan_verified, navent_navigations, liveness_min_score, liveness_checked, liveness_via_api, navent_mode), and an older header is upgraded in place |
| Shared fetch store | `providers/_http-cache.mjs`, `scan.mjs`, `union-portals.mjs` | `CAREER_OPS_HTTP_CACHE_DIR`, `_ONLY`, `_STORE_NO_STORE`; contract in `docs/SHARED_FETCH.md` |
| Postings pool | `lib/postings-pool.mjs`, `scan-ats-full.mjs --pool`, `pool-derive.mjs` | records what a sweep reads before any filter; a person's list in 0.2 s |

Measured on 2026-11-05: the daily check took 2 h 59 min, of which `scan-ats-full` was 2 h 37 min (88 percent);
`scan.mjs` 13 min, of which NVIDIA's Workday board was 559 of 1012 requests because Workday sends `no-store`;
a reader scan against the shared store made 0 requests and returned the same result as the fetcher.

Open, in order:

1. **A full `scan-ats-full.mjs --pool` run** to validate the pool's real size and time. About 2 h 37 min at the
   default DNS cap; see `docs/SHARED_FETCH.md` for what a higher cap does and does not buy.
2. **Check the resolver chain** before raising the cap on any machine (encrypted DNS and plain fallbacks).
3. **The `no-store` decision** for the shared fetcher, and the egress rule for readers (both in `docs/SHARED_FETCH.md`).
4. **bridgeai side:** the hub's `jobfetch` source, the store mount and `jobpush`'s store switch are built there but not
   installed on the VM. Split agreed 2026-11-11 (`docs/SHARED_FETCH.md`, "Shared and personal"): shared boards once a night
   by the fetcher, each person's own list by their bot's cron. Needs a read-only store mode here first (store hits read,
   misses to the network, nothing written to the store); `CACHE_ONLY` would drop a person's own entries silently.
5. **Not measured yet:** a cold full `scan.mjs` (hot-cache runs only), and the CV build step by step.
6. **Ideas not started:** adaptive scan frequency per board from its hit rate, a per-query cache for Bumeran,
   a shared cache of public job text and liveness by URL, search queries generated from the role families,
   pruning for the pool, and more Brazilian employers.


## Upstream sync (2026-11-08)

- Merged upstream `main` 946416b3 (134 commits past v1.39.0, no new release) through `sync/upstream-20261108`; backup branch `integration-pre-sync-20261108`. 11 conflicts, all resolved; `scan.mjs` keeps `title_filter_overrides` working through upstream's new `titleGate` (a test combining overrides with `rescue_title_misses` is still missing). Upstream's `hibob` provider replaced the fork's.
- New fork provider `epam` (careers.epam.com search API, offset param is `from`, size capped at 50; 707 postings in 15 requests). Built under the rewritten rule 6 (#6691): careers.epam.com robots.txt still disallows `/api`, documented in `docs/SOURCE_INDEXING_LOG.md`.
- Suite: 21732 passing, 1 failing: the aggregate "web pdf write-scope unit suites" run, where upstream's `web/tests/lib/stat-file-cache.test.mjs` ("a changed header alias table reparses…") or `pdf-render.test.mjs` fail under load; both pass when run alone, and both fail on pristine upstream in a worktree too.
- Employers once listed as "no supported ATS link found" that are readable after all (checked 2026-11-08): Baufest (upstream `sitemap` provider on its Avature job sitemap, 15 postings; the avature provider still cannot parse `div.itemJob` cards, a candidate upstream fix), Ripio (Teamtailor), Agora (Rippling), Wowza and Telestream (Workable), OLX (Lever EU). Still unreadable: Akamai, Technisys, Synamedia (403), Vidyard (Kula), Ross Video, Lemon Cash, Brightcove, Vimeo, Haivision, Evertz, Daily, BairesDev, Pomelo, Belo, Buenbit, Nubi, Digital House, Clarín, Globo, Zemoga, Intraway, Naranja X.
- Backlog changes: HiBob, GermanTechJobs (RSS) and a generic sitemap provider now ship upstream. ReliefWeb is the only API-key source worth asking for (free `appname`), deferred by the owner. Next builds: avature `div.itemJob` fix, Navent siblings (Laborum, Multitrabajos, Konzerta, Bumeran MX/PE) in `scan-navent.mjs`.

## Upstream sync (2026-11-09)

- Merged upstream `main` 5d0a07e8 (70 commits past 946416b3, still v1.39.0) through `sync/upstream-20261109`; backup branch `integration-pre-sync-20261109`. 3 conflicts: `providers/computrabajo.mjs` and its test keep the fork's provider (upstream's newest-first sort, #6739, is for its URL-based provider; porting `by=publicationtime` to the keyword paths is an open option), and `docs/SUPPORTED_JOB_BOARDS.md` drops the TurboHire "not supported" row now that upstream ships a `turbohire` provider.
- Upstream's `adp-myjobs` catalog entry (ADP) arrived untagged; tagged `{regions: [global], sectors: [tech]}` so `select-portals` stays fully tagged.
- `merge-tracker.mjs` now refuses headerless TSV additions unless `--allow-headerless`; no fork script writes them.
- Suite: 22235 passing, 2 failing before the ADP tag fix: `select-portals` (fixed) and the aggregate "web pdf write-scope unit suites", whose `web/tests/lib/stat-file-cache.test.mjs` ("a changed header alias table reparses…") now fails every run, alone and on pristine upstream 5d0a07e8 too, so it is environmental, not the merge.

## Upstream sync (2026-11-15)

- Merged upstream `main` deb97fcf (285 commits, release **v1.40.0**) through `sync/upstream-20261115`, fast-forwarded into `integration` as `4022ef7f`; backup branch `integration-pre-sync-20261115`. Pushed: `fork/integration` 4022ef7f, `fork/main` deb97fcf.
- 10 conflicts. `scan-ats-full.mjs`: upstream replaced the seed probe with `probeSeedBoards()` (Ashby, Greenhouse and Lever candidates per company, per-host limiter); the fork's `--hiring-only` yc-jobs fallback was re-applied on top of it (runs when no board is found, the board is empty or the probe failed). `providers/computrabajo.mjs` keeps the fork's provider, with upstream #7041's partial-walk marker ported (`markTruncated` on an aborted walk or a `max_pages` stop). The rest kept both sides; Parloa and GetYourGuide take upstream's Ashby boards with the fork's tags.
- New upstream guards the fork had to meet: every `loadSeenUrls()` call passes `scanHistoryPolicy(config)` (fixed in `scan-navent.mjs` and `pool-derive.mjs`); every top-level `scan-*.mjs` must print its summary through `printScanSummaryHeader()` and be listed in `tests/scan-summary-marker.test.mjs` (`scan-navent.mjs` added); new catalog entries need `tags:` (Mubea, Diabeloop, Böllhoff tagged).
- Suite: 24549 passing, 0 failing (the `stat-file-cache` failure seen on 11-08/11-09 did not appear).
- Upstream changed rule 6 (#6691): `robots.txt` no longer gates a provider; a login, a CAPTCHA or the operator asking not to be read still does.

### Field findings (2026-11-15/16)

- **`scan-ats-full.mjs --history-seeds` can hang indefinitely.** On a `--since 14` run all nine ATS sources finished in about 2 h 40 min (checkpoint saved), then the history-seed phase sat for 8.5 h on six idle ESTABLISHED sockets to one Oracle Cloud host; the 5-minute per-board `withTimeout` never fired and nothing was logged. Recovery: kill the process and run again with `--resume` and without `--history-seeds`; the checkpoint carried every offer. Candidate upstream issue (`runHistorySeedScan`).
- **Nightly chain timing:** `scheduled-chain.mjs --with-navent --with-liveness --liveness-min-score 3.5` took 726 s on a normal night (portals 454, Navent 215, liveness 58), against 1413 s for the unfiltered run on 11-11 (−49 %). The portal step is now almost all fetching; Navent's 215 s is its politeness delay. Next levers: run Navent in parallel with the portal scan (different hosts) or every 2–3 days.
- **`prescreen-location.mjs` misses these location shapes** (all seen in one sweep; they reach triage and must be removed by hand): country tag joined to "Remote" (`Sweden · Remote`, `Switzerland; Remote`, `Remote, Hungary`), US state codes (`Remote-MO`, `CT - Work from home`, `Remote, KY`), US government contractors (`Any Location / Remote`), Canadian provinces (`Ontario Remote`, `Remote in Toronto`), `National Remote`, `PL Remote`, and the earlier `Remote (POL)`. 116 of 155 survivors in that sweep were restricted.
- **`fetch-jd.mjs` cannot read BambooHR**, but `https://{tenant}.bamboohr.com/careers/{id}/detail` returns JSON (`result.jobOpening`: `description` HTML, `atsLocation`, `compensation`, `employmentStatusLabel`). It read all nine BambooHR postings the triage could not. Candidate fork enhancement for `fetch-jd.mjs`. Workday postings that the API path misses stay unreadable without a browser.
- **CV render keeps literal `**bold**`.** Summaries written with markdown bold reach the PDF as asterisks (seen on every CV built 11-15/16); fixed per file by converting to `<strong>`. The builder should convert or reject it.
- **`verify-cv-facts.mjs` reads a tool inside parentheses with the closing parenthesis** (`(Resolve, Kdenlive)` → `kdenlive)`), so an `allow_facts` entry never matches it. Workaround: write tool lists without parentheses.

## Upstream sync (2026-11-17)

- Merged upstream `main` 8831748b (92 commits past v1.40.0, no new release) through `sync/upstream-20261117`, fast-forwarded into `integration` as `a2edcf36`; backup branch `integration-pre-sync-20261117`.
- 11 conflicts, all mechanical: the fork keeps playwright 1.65.1 (upstream bumped to 1.65.0) in `package.json` and both Dockerfiles; the five `SKILL.md` argument-hints take upstream's `gambit` plus the fork's `watch`; `AGENTS.md` and `DATA_CONTRACT.md` keep both sides' rows; `docs/SUPPORTED_JOB_BOARDS.md` keeps the fork's ArtStation row with upstream's updated Ashby row.
- Upstream's new catalog entries Avalara (CareerPuck) and Doctolib (Ashby) arrived untagged; tagged so `select-portals` stays fully tagged (same as ADP on 11-09).
- Suite: 24961 passing, 1 failing before the tag fix (`select-portals`, fixed). `verify-pipeline.mjs` on real data: 0 errors.
- New upstream that matters here: opt-in `employment_type_filter` (himalayas, weworkremotely, remotive, ashby, lever); per-source funnel table in the scan summary; Cloudflare challenges named and not retried; Workday postings keyed the same with or without `/en-US/`; `gambit` mode and the `Speculative` state; `keyword-match` lists CV skills the JD does not name; `cv-facts` warns on borrowed metrics in cover prose. The employer registry (`employers/`) grew by ~9,400 boards, but no script reads it yet.
- Still open upstream (not fixed by this sync): the `scan-ats-full --history-seeds` hang on idle sockets and `fetch-jd.mjs` reading BambooHR (see Field findings above).

### Field findings (2026-11-18)

- **The `employers/` registry adds nothing to a full ATS sweep yet.** 9,982 boards after upstream's +569 on 11-18: Greenhouse 4,787, Ashby 3,402, Lever 1,770, Workday 17, others 6. `scan-ats-full.mjs` already reads those three ATSs from full public datasets, and no row carries `countries`, so the registry cannot narrow a sweep to one market either.
- **`title_filter` misses Spanish variants of titles it already has in English.** Replaying `scan-history.tsv` `skipped_title` rows from Bumeran and Computrabajo through `buildTitleFilter()` showed fitting postings dropped ("Editor de Video", "Administrador/a de Redes", "Analista Senior de Infraestructura", "Infraestructura IT"). Navent search keywords and `title_filter.positive` are separate lists, so a keyword searched on Bumeran can still be filtered out by title. Replay the skipped rows after adding a market; `skipped_title` never counts as seen, so the next scan brings the recovered postings back (8 of them on the first run).
- **Bumeran detail pages read with headless `browser-extract.mjs <url> --mode jd`** (12 pages one at a time, no challenge). The earlier "JD unavailable" results came from calling it as `browser-extract.mjs jd <url>`, which the CLI does not accept.
- **HiringRoom tenants** are found only through web search of indexed vacancy pages; see `docs/JOB_SITE_NOTES.md` → HiringRoom.

### Field findings (2026-11-18, second run)

- **`scan --verify` dropped every live Computrabajo posting.** The Apply button there reads "Postularme", which `APPLY_PATTERNS` in `liveness-core.mjs` did not know, so the page came back `no_apply_control` and the row was recorded `skipped_no_apply_control` (16 of 83 on one run, mostly infrastructure roles in Argentina). That status never pins the URL, so the same rows came back on every scan and were dropped again. Fix: `/^postularme\b/i`, anchored at the start of the label so a help link such as "¿Cómo postularme?" does not count; tests in `tests/liveness-core.test.mjs`. Upstream PR career-ops-hq/career-ops#7382 (branch `fix/computrabajo-postularme`, cut from `origin/main`); on `integration` it is a cherry-pick, `f67bf6c7`, because the branch forks from a newer upstream than `integration`. When the PR lands, the next sync brings the same change back and should resolve without conflict.
- **A thin national (Argentina) result had three causes, in this order:** the verify drop above; the Spanish title variants missing from `title_filter` (13 more added after the 16 of the first run: cloud, infrastructure, platform, virtualization, transmission and streaming-operator titles; negatives "Vial" and "Obra Civil"); and the market itself. What remains after both fixes is mostly support-level, Windows/AD/network, or on-site outside the capital region. Pay in local currency was not what excluded them: ARS postings rarely publish a USD figure, so compare the monthly amount with the candidate's USD floor at the current informal rate before discarding on pay.
- **Help-desk and "soporte técnico" titles were left out of the filter on purpose.** They would multiply the inbox with roles that triage then scores as FAIL.
- **Push to the phone is a separate layer from the scan.** The scheduled chain only produces a JSON summary. Delivery to a person's own bot is done by the Hermes side (`jobpush.py`, a no-agent cron job), which sends the triaged results to that person's own Telegram bot, so the bot never needs access to a main mailbox and no notifier (ntfy, SMTP) has to be built here. Per-person `portals.yml` is not synced to the Hermes stacks (personal data), so a title-filter change made locally has to be applied to that person's stack by hand, with their OK.
- **Headless browser to Computrabajo returns 403 after many requests.** The scanner's own client and `browser-extract.mjs` kept working; the raw Playwright probe was stopped at the first 403 and not worked around. Himalayas serves a Cloudflare challenge on some postings: those were classified by the employer's own board title and left unconfirmed.
- **Triage runs optimistic on borderline postings.** One 3.8 triage fell to 3.2 on full evaluation (modality assumed "hybrid" when the posting did not say), and two 3.5 triages were flagged as likely to fall (one did, to 2.7). Read modality from the posting or the board API, never from the title.

## Upstream state (2026-11-21)

- `origin/main` is 214 commits ahead of `integration` (last: `cb84a494`, 2026-11-21). No release newer than v1.40.0 is published (`update-system.mjs check` says up to date); release-please has v1.41.0 staged. Decision: wait for the stable release before syncing.
- A dry merge (`git merge-tree`) conflicts in three files: `providers/computrabajo.mjs`, `modes/README.md`, `openai-directory/skills/career-ops/SKILL.md`.
- The "Postularme" fix is already upstream: PR #7382 landed as `da498222`. Our own `f67bf6c7` becomes redundant for `liveness-core.mjs`; take upstream's side there when syncing.
- What the 214 commits bring: new providers (velorahr, viterbit, wellfound, goldman, SuccessFactors classic, Oracle Recruiting Cloud with an opt-in `oracle_host`, Workday via `myworkdaysite`), about 64 employer-registry commits, `verify-all` for CVs, `confirm-at-employer` without a model, a `proposal` mode, `pii-workspace`, a fix so `visa_filter` no longer keeps a posting that refuses sponsorship, and legal-suffix folding in the scan dedupe key.

### Field findings (2026-11-21)

- **Chain run:** `scheduled-chain.mjs --with-navent --with-liveness --liveness-min-score 3` took 9.6 minutes (scan 149 s, navent 216 s, liveness 212 s, closing-soon 0.1 s) and added 22 postings (16 scan, 6 navent). Inbox went from 14 to 36 pending.
- **Delegated evaluation workers stop at the agency gate, and the inbox does not say which rows are agencies.** Of 21 postings sent to workers, 5 stopped (Aliantec x2, KaizenRH, Baires HR, Cona); a follow-up pair added a sixth (WiTi), which the earlier triage had treated as direct. The tell is in the JD text ("partner estratégico de grandes organizaciones", an unnamed retail group, "importante empresa"), not in the inbox line. Cost: one worker run per agency batch, nothing written, reservations released. A cheap pre-check before dispatch would be to ask the user once per agency name, or to read the agency list the tracker already holds in the Via column.
- **Released report numbers leave permanent gaps.** 335, 336, 339, 340, 342, 343, 345-349 and 351 were reserved and released without a report (pre-screen discards and agency stops); the allocator moved on and did not reuse them.
- **WeWorkRemotely sits behind a Cloudflare challenge.** `fetch-jd.mjs` and `browser-extract.mjs` returned only the related-jobs sidebar and WebFetch got 403. Workers read the JD from the scanner's own public RSS feed and then confirmed it against the employer's Greenhouse API, which gave the same text and a better canonical URL. Nothing was worked around.
- **Oracle HCM (JPMorgan Chase) and Eightfold return nothing from `fetch-jd.mjs`.** For Oracle HCM the public REST API gave the JD. For Eightfold, `GET /api/apply/v2/jobs/{pid}?domain=...` returns one position with its `locations[]`.
- **An Eightfold posting can show one city in `location` and carry a second in `locations[]`.** Mercado Libre's DevOps Engineer Cloud read "Bogotá,Colombia" in the page field while `locations` held "Bogotá,Colombia" and "buenos aires", and the text said "híbrido en Buenos Aires y Bogotá". Reading the structured list settles a location question that the page field alone leaves open.
- **BambooHR:** `fetch-jd.mjs` returned nothing; `browser-extract.mjs` read the page. Same as the open upstream issue noted on 11-17.
- **A job description carried an instruction aimed at AI applicants** (an Ashby posting asked that an AI include a given phrase in the comments). It was quoted as an anomaly in Block G and not acted on, as AGENTS.md requires.
- **Get on Board "Locally remote only" is a residency requirement**, not a remote-anywhere label: the posting named the country candidates must live in. The scanner lists it as "Remote".
- **A WWR listing with "Anywhere in the World" can be US-only at the employer.** Three of the four WWR rows in this run showed a narrower region on the employer's own board (one "Remote (USA)" with in-person onboarding, one "United States (Remote)", one a US requisition plus a Costa Rica one). The aggregator label is not the employer's.

### Field findings (2026-11-22)

- **Upstream moved again:** `origin/main` is 265 commits ahead of `integration` (up from 214); still no release newer than v1.40.0. Newest commits include 337 ApplicantPro boards and 14 Personio boards in the employers registry and a gmail fix that retries leads after a failed pipeline write. Decision unchanged: wait for the stable release.
- **WWR "Anywhere in the World" was US-only again, four times out of four.** A scan of six postings brought four WWR rows (Samsara, Upstart, Upgrade, JFrog); every one named a US-only region in its own text (`Headquarters: Remote, US`, "residing in the US", `United States (Remote)`). Triage should read the `Headquarters:` line of the RSS description before scoring location, not the `Location` field.
- **WWR still answers 403 to WebFetch.** The RSS route through `providers/weworkremotely.mjs` and `makeHttpCtx` (`providers/_http.mjs`) returns the description text, capped near 4000 characters, which is enough to triage. A subagent fetch of the page costs a round trip and returns nothing.
- **A search-engine hit for a posting can point at dead or reshuffled ids.** Three `join.jfrog.com/job/{id}-...` URLs from a web search all returned 404, while the employer's Greenhouse board API (`boards-api.greenhouse.io/v1/boards/{slug}/jobs`) listed the live requisition with its own id, location and `updated_at`. For a company on Greenhouse, the board API is the quickest check of whether a posting is live and where it is hireable.
- **A "Remote, US" board location with no mention of hiring elsewhere is treated as US-only.** It is not proof; the way to settle it is to ask the recruiter before applying.

### Field findings (2026-11-30 / 12-01)

- **Run timings could not be compared across runs.** `liveness_s` went from ~55 s to ~200 s between 11-16 and 11-18 with nothing recorded to say why (a different `--min-score`, a larger tracker, or a slower check). `data/run-timings.tsv` now carries the work behind each step's seconds: `scan_verified`, `navent_navigations`, `liveness_min_score` (`all` with no filter), `liveness_checked`, `liveness_via_api`, and `navent_mode`. Rows written before 2026-12-01 leave them blank.
- **Chain run 11-30:** `--with-navent --with-liveness --liveness-min-score 3` took 589.5 s (scan 159, Navent 215, liveness 216), in line with 18-26/11 (~560 s). Navent is fixed by design (about 35 pages at 6 s apart), so it is now the largest step that is not doing work.
- **Navent can run beside the scan (`--parallel-navent`, opt-in).** Checked before building it: Navent reads only Bumeran/ZonaJobs, which no `portals.yml` board uses; both scanners write `pipeline.md` and `scan-history.tsv` only through `pipeline-lock.mjs`; and neither sees the other's same-day adds in either order (scan.mjs freezes its dedup snapshot at start, Navent's company+role keys are per run), so the order changes no result. Liveness stays after both because it reads the same ATS hosts as the scan. Expected saving: the shorter of the two steps, about 150 s. Not yet measured on a real run; compare `total_s` of `navent_mode = parallel` rows against the sequential ones before making it the default.
- **JD readers, same as before:** WeWorkRemotely gave only its related-jobs sidebar to `browser-extract.mjs`; Himalayas answered with a Cloudflare challenge; Oracle HCM (JPMorgan Chase) read through its public REST API (`recruitingCEJobRequisitionDetails`, finder `ById`). Djinni, Lever, Teamtailor and EPAM read with `fetch-jd.mjs`; Get on Board with `browser-extract.mjs`.

## Upstream sync (2026-12-02)

- Merged release **v1.41.0** (`career-ops-v1.41.0` 22a615dd, 687 commits; `origin/main` is 66 past it) through `sync/upstream-20261202`, fast-forwarded into `integration` as `8def1c4e`; backup branch `integration-pre-sync-20261202`. The release tag is `career-ops-v1.41.0`, not `v1.41.0`: fetch it with `git fetch origin tag career-ops-v1.41.0`.
- 16 conflicts. Upstream moved the file table out of `AGENTS.md` into `modes/_files.md` (AGENTS.md now has a 40,000-character cap, `tests/agents-md-size.test.mjs`): fork script rows go in `modes/_files.md` from now on. Upstream added a per-entry `title_filter` (#7244); `scan.mjs` passes the company name to the entry's gate so `title_filter_overrides` still apply. Upstream merged the fork's Computrabajo "Postularme" fix (#7382); the fork's Computrabajo provider is kept with #7384's linear tag strip.
- New upstream guards the fork had to meet: every Playwright launch that loads third-party pages imports `chromium` from `lib/hardened-chromium.mjs` (egress filter) and is listed in `tests/egress-proxy.test.mjs` (`scan-navent.mjs` added; a live Bumeran dry run read 8 postings through it); `renameSync` goes through `renameSyncWithRetry` (`lib/rename-retry.mjs`); provider tag strips use `/<[^>]*(>?)/g` with a replacer (`tests/providers/linear-tag-strip.test.mjs`); new catalog entries need `tags:` (13 upstream entries tagged); a mode file, `modes/_custom.md` included, never runs `precheck-duplicate.mjs` / `archive-posting.mjs` / `keyword-match.mjs` directly (`tests/mode-command-arguments.test.mjs`).
- Suite: 28682 passing, 1 failing: `portals-template-in-registry` on Naturgy, an upstream entry. The test treats everything new against `HEAD^1` as added by the commit, which in a merge from upstream includes upstream's own additions. Expected after any upstream merge; not a fork defect.

### Field findings (2026-12-02)

- **`--parallel-navent` measured:** 519.1 s total against 589.5 s for the last sequential run (−12 %). Scan 198 s and Navent 219 s overlapped as planned (≈155 s saved), but liveness rose to 300 s for 91 postings checked (29 through an API), so the net saving was 70 s. The liveness count was not recorded before 12-01, so whether the rise is a bigger tracker or slower checks is unknown. 22 new postings, no duplicates between the two scanners. One or two more runs before making it the default.
- **`prescreen-location.mjs` misread `local:jds/…` lines** (fixed `85b496b1`): such a line is `local:… | url | company | role | notes`, with no location column, so the role title was read as an on-site place and every hand-saved JD in the inbox would have been discarded. Its location is now undeclared; a restriction in the URL slug still counts. Its known miss remains: `Sweden (Remote)` and similar country-plus-Remote strings pass.
- **A retitled posting becomes a second tracker row.** A Teamtailor posting kept its job id (`/jobs/578245-…`) but changed its title and URL slug. The two employer-controlled URLs differ, so `merge-tracker.mjs` would treat them as different openings. Handled by hand: no new row, a re-evaluation note on the existing one. A URL key that reads the Teamtailor job id (as `url-key.mjs` does for LinkedIn and Indeed) would catch it.
- **One requisition, several URLs.** An Ashby board published one requisition five times on the same day, once per country hub (LatAm, Mexico City, Bogotá, São Paulo, Santo Domingo). A Lever board kept one evergreen talent-pool posting since 2024 with about 20 copies, one per country. Both look like separate openings to the scanner.
- **`role-clarity.mjs` is English-only:** on a Spanish JD it reports all six points missing, which reads as a vague posting. The evaluation workers noted it as unreliable; it should not count against Spanish postings.
- **`verify-pipeline.mjs` (v1.41.0) now checks the layout of `output/`:** deliverables plus one `diagnostics/` subdirectory. Fork habits that it flags: `cv-payloads-{date}/` folders, `notes/`, `tools/`, `upload/`, and draft names that lead with a report number but do not follow `{NNN}-{company}-{kind}-{candidate}-{date}`. Warnings only.
- **JD readers:** Bumeran detail pages stay unreadable without a browser (`fetch-jd.mjs` and WebFetch both empty); Navent's own scanner never opens them by design. Getonbrd shows "Closed job" on dead postings and `check-liveness.mjs` reads it. Oracle HCM and Djinni read through their APIs; Lever and Teamtailor through `fetch-jd.mjs`.

### Field findings (2026-12-09)

- **Upstream sync by cherry-pick, not merge.** v1.41.0 is still the last release (v1.42.0's release PR is open, 367 commits on `main`). Picked into `integration` and pushed (`a1f917dd`, then `f840bf06`): liveness (empty 2xx, landing-page redirect, DNS sinkhole, UK Gov/NHS, Apple Apply control, ITJobs, "no longer" wording), tracker lookups and report-link containment, the batch blacklist gate, click-tracking params, HTTP-cache hardening and response replay (#8742), the rate-limit retry for boards and Greenhouse, `check-liveness --pipeline`, and the whole Workday chain (#8455, #8494, #8503, #8528, #8530, #8653, #8739). A chain must be picked whole and in commit order: each commit conflicts when its predecessors are missing, and most of those conflicts then disappear. Resolved by hand: `scan.mjs` (keeps `title_filter_overrides` beside the new host pacing), `scan-ats-full.mjs` (an `err` vs `fetchError` rename and an import line), `providers/_http-cache.mjs` (the fork's `storeNoStore` mode now returns `{ text, entry }` like upstream), `check-liveness.mjs` (`--min-score` beside `--pipeline`). Full suite on the picked tree: 28,856 passing, 0 failing. Still out: #8762 (posting age on the earliest scan-history date) needs #8250, the streaming rewrite of `scan.mjs`'s history reader, first, and `scan.mjs` is the file the fork changed most; #8570 (CRLF/BOM readers) conflicts in `sync-batch-input.mjs`. Do both in a throwaway worktree, one at a time.
- **A new fork script must be registered in `lib/update-manifest.mjs` (`SYSTEM_PATHS`).** `test-all.mjs` fails on a tracked file listed in neither `SYSTEM_PATHS` nor `USER_PATHS`; `pipeline-mark.mjs` was pushed unregistered and fixed in `74f604ce`. Run the whole suite before the first push of a new script, not only its own test.
- **`--parallel-navent`, third run: 285 s** (scan 185, Navent 220 overlapped, liveness 65 for 18 postings with `--liveness-min-score 3.5`), against 519 s and 589 s sequential. +40 postings.
- **`pipeline-mark.mjs` (new, `tests/pipeline-mark.test.mjs`):** records triage FAILs and finished evaluations in `data/pipeline.md` from a TSV decisions file, with the `data/discard.log` row for each FAIL. Before it, this was a hand edit of a 12,000-line file.

## freehire.me source (2026-12-10)

`providers/freehire.mjs`, opt-in as a `job_boards:` entry. Fork-only: freehire is a meta-aggregator, which the Source Indexing Policy (rule 5) keeps out of upstream.

**Terms read in full** (https://freehire.me/terms, dated 2026-10-28):

- Without a plan the API is "for personal and non-commercial use — your own job search, research, or a tool you run for yourself". No key, no account.
- "Showing our postings in a product or service you offer to others, paid or not, needs a plan." Enable it only on an install whose user is searching for themselves.
- "No scraping beyond our documented API." Hence the liveness and JD rungs read `/api/v1/jobs/{slug}`, and no page is loaded.
- Not covered by the terms: whether a keyless user may keep what they read (the storage licence is written for API plans), and what counts as non-commercial. The scanner keeps title, company and link in the user's own files. Questions go to hello@freehire.me.
- `llms.txt` words the paid boundary more broadly ("Showing or storing the data in a product needs a plan") than the terms do.
- `robots.txt` disallows `/api/v1/go/`, the click-counting redirect behind `apply_url`. It is never requested. The employer's own link is a paid field.

**Credit, tracking and exit** are in `docs/SOURCE_CREDITS.md`: `watch-source-terms.mjs` reports changes to their terms, privacy and robots pages (last step of `scheduled-chain.mjs`). `freehire.me` is in `url-key.mjs`'s aggregator list, so confirm-at-employer and the tracker merge never take it for an employer. The boards the scan reads directly are excluded in `portals.yml`: `scan-navent.mjs` runs after `scan.mjs`, so freehire's copy would have won the company-and-title dedup. With those exclusions the 2026-12-10 trial gave 134 rows.

**What is sent:** the search filters, the IP address and the user agent `career-ops/freehire-provider`. No key, CV or profile data.

**Trial, 2026-12-10** (`--dry-run`, one 7-day window, Argentina plus LatAm and global remote): 141 rows passed the title filter, 137 new by company and title against `scan-history.tsv`, 115 of them listing Argentina. Liveness at the employer was not checked. `whatjobs-ar` is excluded by default (descriptions crossed between postings). The service answered one HTTP 503 "search is busy" in about a hundred requests.

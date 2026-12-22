# Sources this fork reads, and how to follow them

Every job this fork finds comes from someone else's work. Name the source wherever its data is used: in docs, in the scan output, and when a posting is shown or reported. A new source gets a row here before it is enabled.

The project itself is [career-ops](https://github.com/career-ops-hq/career-ops) (releases: https://github.com/career-ops-hq/career-ops/releases). Upstream's own sources are listed in [SUPPORTED_JOB_BOARDS.md](SUPPORTED_JOB_BOARDS.md) and judged in [SOURCE_INDEXING_LOG.md](SOURCE_INDEXING_LOG.md).

## freehire

| | |
|---|---|
| Site | https://freehire.me |
| Source code (MIT) | https://github.com/strelov1/freehire |
| Follow releases | https://github.com/strelov1/freehire/releases.atom |
| Terms | https://freehire.me/terms (dated 2026-10-28; reviewed 2026-12-10; privacy page changed 2026-12-17, read and accepted 2026-12-20: the new text only adds ad-conversion measurement for browser visits from outside the EU/EEA/UK, nothing about API clients) |
| API | https://freehire.me/openapi.yaml · https://freehire.me/llms.txt |
| Operator | ILYA STRELOV TECNOLOGIA DA INFORMACAO LTDA, Florianópolis, Brazil |
| Contact | hello@freehire.me |
| In this repo | `providers/freehire.mjs`, API liveness in `liveness-api.mjs`, JD reading in `browser-extract.mjs` |

**Our conditions of use** (from the terms): personal, non-commercial job search; documented API only; nothing shown to third parties and nothing redistributed; stay under the rate limit. The client names itself (`career-ops/freehire-provider`), as they ask.

## Other sources added by this fork

Their terms are not tracked automatically yet. Add them to `data-static/source-terms.json` to track them.

| Source | Site | Provider |
|---|---|---|
| ArtStation Jobs | https://www.artstation.com/jobs | `artstation` |
| Djinni | https://djinni.co | `djinni` |
| EPAM careers | https://careers.epam.com | `epam` (now part of upstream) |
| EntertainmentCareers.net | https://www.entertainmentcareers.net | `entertainmentcareers` |
| Games Jobs Direct | https://www.gamesjobsdirect.com | `gamesjobsdirect` |
| Games Workshop careers | https://jobs.games-workshop.com | `gamesworkshop` |
| Hacker News Jobs | https://news.ycombinator.com/jobs | `hackernews-jobs` |
| Mercor | https://work.mercor.com | `mercor` |
| Remote Game Jobs | https://remotegamejobs.com | `remotegamejobs` |
| SoftServe careers | https://career.softserveinc.com | `softserve` |
| Work With Indies | https://www.workwithindies.com | `workwithindies` |
| Y Combinator jobs | https://www.ycombinator.com/jobs | `yc-jobs` |

## What we give back

- **Credit**, with a link to the site and to the repository.
- **Bug reports.** When a source's data is wrong, write to them with the posting ids that show it. A person sends it; the agent only drafts.
- **Good manners:** identify the client, keep request volume low, send people to the source and to the employer.

## When the terms change

`node watch-source-terms.mjs` compares each tracked page (terms, privacy, robots.txt) with the text last reviewed, and prints the lines that changed. `scheduled-chain.mjs` runs it as its last step; run it by hand before a scan otherwise. It never turns a source off by itself.

When it reports a change:

1. Read the page, not only the diff.
2. **Still acceptable:** `node watch-source-terms.mjs --accept <id>`, update the row above and commit.
3. **Not acceptable, or unclear:** leave the gateway. Each step goes further:
   - Set `enabled: false` on the entry in `portals.yml`. No more requests from the scan.
   - Discard the pending rows that point at the source, so liveness checks stop asking it.
   - Remove the code: the provider, its `liveness-api.mjs` and `browser-extract.mjs` entries, its host in `url-key.mjs`, its tests and its registry entry.
   - Stop following the project, and delete any stored data its terms require.

   Keep the row here with the date and the reason, so it is not added again by mistake.

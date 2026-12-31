# Architecture

## The pipeline

```
League provider (Sleeper or ESPN)  src/providers.mjs picks it from LEAGUE_PROVIDER
    ↓  provider client, in its own directory (src/sleeper/client.mjs, src/espn/client.mjs)
Fetch
    ↓  provider normalizer (src/sleeper/normalize.mjs, src/espn/normalize.mjs), through provider.mjs
Normalize
    ↓  src/storeCore.mjs (over src/store.mjs on disk, or createMemoryStore)
Snapshot / persist
    ↓  src/analysis/
Analyze
    ↓  src/promptContext.mjs
Build prompt context
    ↓  src/generate.mjs  (optional)
Generate
    ↓  src/validate.mjs
Validate
    ↓
the league's chat / iMessage / a file
```

`src/edition.mjs` is the sequence (`prepareEdition`, `recordEdition`);
`src/pipeline.mjs` opens the league, captures a week and reads saved history.
`src/cli.mjs` is the interface. None of them contains domain logic.

## Why the stages are separate

Because the failure modes are different, and mixing them makes bugs
undiagnosable.

- Provider code (the platform's API and its field names) contains no roast-writing logic.
- Prompt files do not determine matchup pairings.
- Renderers do not calculate rankings.
- Ranking logic knows nothing about any platform's chat formatting.
- Snapshots are written before any editorial generation happens.

When output is wrong, this separation makes it answerable whether the data was
wrong, the analysis was wrong, or the writing was wrong.

## Package root and workspace root

Two directories, never confused (`src/config.mjs`):

| Root | What lives there | At run time |
|---|---|---|
| `PACKAGE_ROOT` (from `import.meta.url`) | `prompts/`, the `config/editorial.yml` and `config/rankings.yml` defaults, `config/bye-weeks.<season>.yml`, `config/prospects.example.yml`, `config/voice.example.md`, empty `rookie-draft.yml` / `guillotine.yml` / `rivalries.yml` templates | read only |
| workspace (`config.workspaceRoot`) | one league's `.env`, its `config/rookie-draft.yml`, `config/guillotine.yml`, `config/rivalries.yml`, `config/storylines.yml`, `config/voice.md`, `config/seasons.yml`, `config/prospects.<year>.yml`, and `data/` and `output/` | read and written |

The workspace is chosen by `resolveWorkspaceRoot`: `--workspace <folder>`, then
`PRESSBOX_WORKSPACE`, then the working directory. It cannot come from `.env`,
because `.env` is in it. A named folder that does not exist is refused rather
than created (only `init` creates one). A relative `DATA_DIR` or `OUTPUT_DIR`
is taken from the workspace.

A folder is a league workspace when it holds a `.env` (`src/workspace.mjs`).
Every command that reads or writes a league (`requireLeague` in `cli.mjs`)
refuses to run outside one, naming `init` as the fix — even with
the provider's league ID (`SLEEPER_LEAGUE_ID` for Sleeper) exported in the shell, so a league's history is never
started in whatever folder happens to be current. `doctor` reports the same and
stops before contacting the provider; `check` needs no league.

`.env` is read into the config, never into `process.env`
(`environmentWithFile`), so loading one league leaves nothing behind for the
next. A real environment variable still overrides the file.

`init` makes the folder and runs `setup.mjs` in it. Setup asks for the league
(confirmed against the provider at entry, through `lookupLeague`), declares the format (Sleeper's reading is
offered first; it is guillotine when Sleeper runs the league as Chopped, and a
guillotine league run by hand has to be chosen; when `.env` already declares
something else for a Chopped league, that stays the default and setup says the
two differ), shows the scoring profile back, then asks what that format needs:
a dynasty league's rookie draft order from common presets, its later-round
order and tank watch start week; a guillotine league gets the empty `guillotine.yml` ledger, which setup says is
only for corrections when Sleeper reports the chops. Every answer is read
by the parser `loadConfig` uses (`src/init.mjs`), the rookie draft file is read
back through them before it is written, and the finished folder is loaded with
`loadConfig` before setup reports success. It never writes a prospect board:
it points at `prospects.example.yml`, because a board is the operator's sourced
opinion. Started in the package folder itself, setup asks for a league folder
outside it (offering `~/leagues/<league name>`) rather than writing `.env`
into the package. On a second run the existing answers are the defaults, and
`.env` and `rookie-draft.yml` are only replaced after asking, with a backup.

`migrate <folder>` (`copyLeagueWorkspace`) copies a league into a new or empty
folder: `.env`, the league's config files, a workspace's overrides, and the
whole data and output folders, at the same relative paths. It never moves or
deletes. Copied from the package folder, the shipped defaults stay behind and
so does a template (`rookie-draft.yml`, `guillotine.yml`, `rivalries.yml`) that declares
nothing. A `DATA_DIR` or `OUTPUT_DIR` outside the source is refused, because
the copied `.env` would point both leagues at one history.

Every write goes through `config.dataDir` or `config.outputDir`, so nothing is
ever written into an installed package. Only `config.mjs` (whose `diskReadText` feeds
`loadAssets` in `src/assets.mjs`) and `cli.mjs` (doctor, setup) refer to
`PACKAGE_ROOT`, and `tests/workspace-root.test.mjs` holds that line.
The prospect board has no package fallback: `loadProspectBoard` needs the
workspace's config folder.

Run from a checkout's own folder, the two roots are the same directory, which
is how a cloned repository covering one league keeps working unchanged.

### The league file

A league file (`src/leagueFile.mjs`) is one JSON file holding a league's
history and settings, so a league can move between the CLI and the website,
or between machines. `export-league [file]` writes one from a league folder
(by default `output/<display-name>.fantasy-pressbox.json`); `import-league
<file>` turns one into a league folder. Both go through the same validator
the website uses.

This is the current shape, version 3. A file is **written at the lowest version
that can hold it**: with no season summary, storylines or voice it is version 2,
and then with `league.seasonIds` empty and no `settings.lastPlace` it is version
1, each without the keys it does not need. In memory a file is always at
the current version, with `seasonIds` present.

```json
{
  "schemaVersion": 3,
  "kind": "fantasy-pressbox.league",
  "writtenBy": { "package": "fantasy-pressbox", "version": "0.2.0", "surface": "cli" },
  "writtenAt": "2026-10-14T18:00:00.000Z",
  "league": { "provider": "sleeper", "leagueId": "000000000000000002", "seasonIds": { "2025": "000000000000000001" } },
  "settings": {
    "displayName": "Taco Tuesday League", "format": null, "season": null, "week": null,
    "firstSeason": null, "espnRoute": null, "tone": null, "roastIntensity": null, "postFormat": "sleeper",
    "maxChars": null, "rankEmoji": { "mode": "default" }, "editorial": null, "rankings": null,
    "declared": { "eliminations": null, "rookieDraft": null, "prospects": {}, "rivalries": null, "storylines": null }
  },
  "seasons": {
    "2026": {
      "raw": {}, "import": {}, "snapshots": {}, "rankings": {}, "predictions": {},
      "market": {}, "tankWatch": {}, "editions": {}, "summary": {}
    }
  }
}
```

- **Seasons mirror the store one to one.** Each kind of history is a store
  kind (`tankWatch` is `tank-watch`) and each entry is one of its files, named
  without `.json`: `seasons["2026"].rankings["week-3"]` is
  `data/rankings/2026/week-3.json`. An import writes each file back as the
  store writes it, so a folder exported and imported again has the same
  `data/` files byte for byte. `editions` holds each saved reply's whole
  text (`week-<n>-<task>`), one a week for each edition, which `record` and
  `--generate` save: previews and rankings from 0.2.0, every edition after
  0.7.0. Any package that reads version 1 reads them all. `summary` is the store's
  `season-summary`, with one entry, `summary`
  ([The season summary](#the-season-summary)).
- **Each season can name its league ID.** Sleeper gives a league a new ID every
  season. `league.leagueId` is the ID now; `league.seasonIds` holds the ID each
  other season came from, and is `config/seasons.yml` in a league folder: one
  `2025: "000000000000000001"` line a season, the ID in quotes. It is declared,
  so it outlives the `data/league-history/` cache. A bad season, a bad ID, one ID
  under two seasons, the current ID and the declared current season are refused.
  `inspectLeague` lists every season on file with its ID. Offline, the ID now is
  taken for the newest season's, unless that season or a later one is declared;
  any other undeclared season is "not known". ESPN keeps a league's ID
  (`keepsLeagueId` on the provider), so there every season came from the one ID,
  unless a saved league page names another or the league was made again under a
  new one.
- **A setting is what the folder declares**, null when it declares nothing so
  the package default applies. From `.env`: `displayName`
  (`LEAGUE_DISPLAY_NAME`), `format` (`LEAGUE_FORMAT`), `season`
  (`LEAGUE_SEASON`, else `SLEEPER_SEASON`), `week` (`FANTASY_WEEK`),
  `firstSeason` (`LEAGUE_FIRST_SEASON`, a year; optional in the file, so a
  file written before it existed reads it as null, and not in the required
  settings keys; the cached season chain in `data/league-history/` stays out
  of the file), `lastPlace` (`LAST_PLACE`, one of `LAST_PLACE_VALUES`; its key is
  left out, not null, when it is off, and so is `voice`'s), `espnRoute`
  (`ESPN_ROUTE`), `tone` (`PRESSBOX_TONE`, else `tone` in
  `editorial.yml`), `maxChars` (`POST_MAX_LENGTH`, else
  `SLEEPER_POST_MAX_LENGTH`, else `editorial.yml`), and `rankEmoji`:
  `none` when emoji are off (`INCLUDE_EMOJI`), `custom` with the table when
  `editorial.yml` has a `ranking_emoji` table, `default` otherwise.
  `roastIntensity` is `editorial.yml`'s `roast_intensity`; `editorial` is the
  rest of that file, and `rankings` is `config/rankings.yml`. `declared` holds
  `guillotine.yml`'s eliminations, `rookie-draft.yml`, `rivalries.yml`,
  `storylines.yml` and every `prospects.<year>.yml`. `voice` is
  `config/voice.md` as `{ guide, samples: [text] }`, with a guide, a sample or
  both. `postFormat` is the website's posting choice; the CLI
  takes it from `--format` on each run.
- **What the provider said about the league is not a setting.** Its name, its
  detected format and whether it is best ball are in each saved week
  (`snapshots["week-3"].league`), and `inspectLeague` reads them from the newest
  one. So best ball needed no new key. A file whose weeks do not say reads as not known (`bestBall: null`).
- **The folder is read through an allowlist** (`leagueFileFromWorkspace`): from
  `.env` only `LEAGUE_FILE_ENV_KEYS`, every other line dropped before its value
  is read; the config files above; `data/<kind>/<YYYY>/<name>.json`. Everything
  else, `data/cache/` among it, is listed as not read and never opened. So the
  file never holds an API key, `ESPN_S2`, `ESPN_SWID`, `AI_PROVIDER`,
  `AI_MODEL`, `DATA_DIR`, `OUTPUT_DIR` or `DEBUG`.
- **Saved ESPN pages lose their people** (members, owners, first and last
  names, every braced GUID): see "The league file" in `docs/espn-data.md`.
  `serializeLeagueFile` refuses a file still holding a value shaped like an
  ESPN member ID.
- **Refused, naming the field:** an unknown top-level key, settings key, `kind`
  or kind of history; a malformed entry (`seasons.2026.rankings.week-3.rankings
  must be a list`); a schema version newer than the package reads, in plain
  words ("Update the package"). An older version is migrated (`MIGRATIONS`):
  version 1 had no `league.seasonIds`, so it reads as an empty map, and
  versions 1 and 2 had no summary, storylines or voice, so a file that says it is
  one of them and holds any of those keys is refused. The JSON is read with `parseJsonSafely` at
  `LEAGUE_JSON_LIMITS`.
- **Older packages.** A package that reads only version 1 (0.6.1 and older) can
  open a file that names no earlier season's league ID and has no `lastPlace`,
  season summary, declared storylines or voice, however many seasons it holds, because
  that file is written as version 1. It refuses a file with either of the first
  two, which is version 2 (0.7.0 reads it), and one with a summary, storylines
  or a voice, which is version 3. `serializeLeagueFile` picks the version
  (`atLowestVersion`) and never drops a value to reach a lower one. A new key or
  kind of history needs a version above 1, is left out while empty or unset, and
  only a file that holds it is written at that version.
- **Written unindented, raw bundles included.** One invented 12-team, 17-week
  dynasty season (`node scripts/measure-league-file.mjs`, 2026-12-30) is
  2,629 KB with its raw bundles and 2,413 KB without (6,533 and 5,924 KB
  indented; 296 and 253 KB gzipped). The raw bundles are 216 KB of it, against
  1,264 KB of snapshots and 832 KB of trade values, and the FAAB market reads
  them, so they stay in.
- `import-league` writes into the workspace (`--workspace`, then
  `PRESSBOX_WORKSPACE`, then the current folder), creating it if needed. It
  refuses a folder that is already a league, the package folder, and any file
  that already exists; the `.env` is written last.

### Keeping the weeks a build fetched

The command line saves every week it captures. The website builds against a
throwaway store, so it keeps the finished weeks with `keepSettledWeeks({ from,
into, league })` (`src/keepWeeks.mjs`, exported by core): `from` is the build's
store, `into` the league's. Only `league.season` is read, and `from` is never
changed.

- **Raw bundle and snapshot go together.** A week is copied when its snapshot
  is settled (`isSettledSnapshot`) in `from` and not in `into`; both replace any
  unsettled copy, and the snapshot keeps its `savedAt` and `backfilled`. A
  settled week in `into` is not touched, even if its raw bundle is missing. A
  week with no raw bundle in `from` is not copied over one `into` holds.
- **Market values** are copied for any week `into` has none for, settled or
  not: the first fetch for a week, usually before kickoff, is the one that
  counts.
- **Nothing else** is copied: `player-stats`, `player-projections` and
  `league-history` are caches, and rankings, predictions and editions are
  `recordEdition`'s job.
- A raw ESPN bundle is stripped of its people first
  (`stripEspnPersonalData`), as `leagueFileFromWorkspace` does.

It returns `{ raw, snapshots, market }`, the week numbers kept of each. All
three are kinds version 1 has, so a file that only gained weeks is still written
as version 1. Keeping all 17 weeks of the invented season takes a file holding
only what was recorded from 317 KB to 2,629 KB (30 to 296 KB gzipped).

### Moving to the next season

`src/nextSeason.mjs` moves a league file to the league's next season. Core
exports it, so the website and the command line take the same step.

`planNextSeason({ file, leagueId })` reads the new league and changes nothing.
It refuses, in `plan.refusal`, a new season that is not later than the one on
file, and a league whose chain of `previous_league_id` does not reach the ID on
file. Only `recreated: true`, the operator's word that the league was made again
from scratch, goes past the second. It reports, and does not refuse: weeks with
no settled snapshot, rosters whose manager (Sleeper's `owner_id`) changed, and
declared rivalries to look at again. `plan.notes` says each in words both
surfaces print.

`applyNextSeason({ file, plan })` gives back a new file. Every season's history
is as it was. The old ID goes into `league.seasonIds`, and `settings.season`,
`settings.week` and the declared eliminations are cleared. Nothing reads a past
season's declared eliminations: each saved guillotine week carries its own
ledger. A recreated league with no `firstSeason` gets the oldest season known,
because its new chain starts again.

An ESPN league keeps its ID, so only `settings.season` changes. ESPN is never
asked: the plan reads saved pages, and says to import the new season's. On
`ESPN_ROUTE=fetch` the caller passes the league it opened as `opened`.

`next-season` in `src/cli.mjs` does this to a league folder, through
`src/nextSeasonFolder.mjs`. Unsettled weeks stop it, or are caught up through the
old ID first. It then writes only what differs between the two league files, in
this order: a line in `config/seasons.yml`; `config/guillotine.yml` renamed to
`guillotine.<season>.yml` when it declares eliminations; and `.env` last, which
is what moves the folder. Until then the folder is on the old league, so running
the command again finishes an interrupted move. `folderChanges` reads the edited
text back and refuses unless it gives exactly the planned settings. A key set in
the shell would override the new `.env`, so that is refused too. An ESPN folder
whose season has nothing saved yet was just moved, and is not moved again.

After the yes and before the first of those writes, the command builds and saves
the ended season's summary, the one file it adds under `data/`. A summary that
cannot be built is one printed line, and the move goes on. A move run again
builds it again.

### The season summary

`buildSeasonSummary` in `src/seasonSummary.mjs` works out one finished season's
facts, under 6 KB for a 12-team league. Core exports it, so the website builds
the same summary from a league file's store. It fetches and saves nothing: the
caller passes the store and, where it could ask the provider, the league and its
bracket (`lookupSeason` on the provider). `store.saveSeasonSummary` files it as
`data/season-summary/<season>/summary.json`. It is derived, so building it again
replaces it.

- **Unknown is null, with an entry in `missing`** (`{ fact, reason }`), never a
  guess or a zero. ESPN brackets are not read, so an ESPN season has no champion.
- **The championship game** is the last round's one game, or the one fed by two
  winners. Sleeper does not document `p`, so it is only a check: a last-round
  game marked first place that is another one leaves the champion unknown.
- **Standings** are the last regular week's saved records when they count exactly
  that many weeks. Otherwise they are counted from the saved weeks, which needs
  every one of them.
- **The start of the playoffs**, with no league to ask, is the first saved week
  with a bracket, when the week before was saved without one and the week's games
  are the bracket's first round.
- **The publication's record** starts from the preseason ranking, else the first
  weekly one, passing over any written after the fact (`withQuotability`).
  Predictions are graded by `gradePredictions`.
- **Whether the season is over** is the provider's answer (`seasonIsOver`). For a
  season with a later one after it the caller says so (`over: true`), and nothing
  is asked. A season still under way is a `SeasonSummaryError`.
- **People:** teams go by roster ID and team name only. A team shown under its
  manager's username is written as `Roster 4`, and a rivalry that names no team
  of the season is listed by its place, not by what was written.

**Fetching an earlier season** (`season-summary --season <year> --fetch`,
`fetchEarlierSeason` in `src/cli.mjs`). Sleeper still answers for a past
season's league under that season's own ID. The ID comes from
`config/seasons.yml`, else from the chain of `previous_league_id`
(`lookupEarlierSeason` on the provider; ESPN has none, so it is refused there).

- **The old league is opened as its own**, with the format Sleeper gives it.
  `LEAGUE_FORMAT`, the season, week and first-season keys, the declared
  eliminations and the rookie draft order are the current season's, so they are
  left out (`earlierSeasonConfig`).
- **`catchUpWeeks` saves it** under its own year, so a settled week is never
  fetched or changed and an interrupted run is finished by the next. Then
  `planSeasonLine` adds the one line to `config/seasons.yml`.
- **Each snapshot is `backfilled` and `fetchedAfterSeason`.** The second flag
  tells a season nobody covered from one caught up while it was current: only
  then does `missing` name the rankings, predictions, trade values and names
  used during the season.

### Workspace overrides

A workspace may adjust the shipped defaults without copying the package:

- `config/editorial.yml` and `config/rankings.yml` in the workspace are layered
  over the shipped files with the same `readYamlFile` and the same
  `replaceKeys` (a `ranking_emoji` table or a weight set replaces, the rest
  merges). The merged weights are still checked to sum to 1.0, and a setting
  that is a table in the shipped file cannot be overridden by a bare value.
- `prompts/<name>.md` in the workspace shadows the shipped prompt of the same
  name; every other prompt still comes from the package. `readPrompt` reads
  either through `renderFormatBlocks`, so an override's `<!-- format: -->`
  blocks resolve exactly as the shipped prompt's do.
- League-specific files (`.env`, `rookie-draft.yml`, `guillotine.yml`,
  `rivalries.yml`, `storylines.yml`, `voice.md`, `seasons.yml`, `prospects.<year>.yml`) are never layered: they come from the workspace only.
- When the workspace is the package folder there is nothing to override, so none
  is reported.

`doctor` prints where `.env`, `rookie-draft.yml` and `guillotine.yml` were read
from, lists each overridden config file and prompt with its path, and flags a
workspace prompt whose name matches no shipped prompt (it would never be read).

## Module map

| Path | Responsibility |
|---|---|
| `src/lib/yaml.mjs` | A small YAML reader, so `config/` needs no dependency, and `stringifyYaml`, which writes only what the reader reads back as the same value (import-league's config files) |
| `src/lib/safeInput.mjs` | The rules every parser applies to text a stranger could hand it: refuse keys named `__proto__`, `constructor` or `prototype`, and enforce size, nesting-depth and string-length limits (`CONFIG_LIMITS` for settings, `LEAGUE_JSON_LIMITS` for league JSON). `parseJsonSafely` and `safeJsonReviver` read league JSON; the YAML reader and `deepMerge` use the same checks. Refusals name the file and field, never a value; a key named to find the field is cut to 40 characters with control characters removed (`shownText`), and a message passed on from another parser has every long or unprintable text of the file it read replaced the same way (`fileTexts`, `withoutFileText`, then the `boundFileText` backstop), so a league file cannot write its own refusal. The CLI's messages about a person's own files are unchanged, except that a list of unknown keys, or a value a prospect board refusal names, is cut at 40 characters there too. No `node:` imports |
| `src/lib/envText.mjs` | `.env` parsing, so secrets need no dependency, and `parseEnvAllowlist`, which drops every key but the allowed ones before reading its value. `setEnvValue` changes one key and leaves every other line as it is. No `node:` imports |
| `src/lib/env.mjs` | Reads a `.env` file from disk through `envText.mjs`, under any real environment variable |
| `src/version.mjs` | The package's name and version as code, for the browser; a test holds them to `package.json` |
| `src/config.mjs` | The CLI half of settings: reads flags, `.env` and `config/*.yml` from disk and hands them to `resolveSettings` (`src/settings.mjs`); owns the package root and the workspace root (above) |
| `src/settings.mjs` | The pure settings layer: defaults (`DEFAULT_EDITORIAL` among them), `deepMerge` and `mergeSettingsLayer`, validation, `resolveSettings`, `resolveRankingWeights`, `rankEmoji`. No `node:` imports |
| `src/assets.mjs` | `loadAssets(readText)`: the prompts, the default config and `byeWeekTable(season)`, read through the `readText` it is given. No `node:` imports |
| `src/promptTemplate.mjs` | The blocks inside prompts: `renderFormatBlocks` (`<!-- format: -->`), `renderLengthBlocks` (`<!-- length: -->`, short or full) and `renderContextBlocks` (`<!-- if: -->`) |
| `src/workspace.mjs` | What makes a folder a league workspace, the refusal outside one, and the copy-only `migrate` |
| `src/init.mjs` | What init offers and writes, without the terminal: format choices, rookie draft presets, answers read by the loader's parsers, and a `rookie-draft.yml` checked back through them. `setup.mjs` asks the questions |
| `src/format.mjs` | The league format taxonomy: valid types, declaration parsing, resolution |
| `src/prospectBoard.mjs` | The declared prospect board: parsing, its age, `prospectBoardView` and `prospectBoardUnavailable` |
| `src/rookieDraft.mjs` | The declared rookie draft order rule (`config/rookie-draft.yml`): parsing, group sizes, plain-words description, and the refusal to project an order without one |
| `src/providers.mjs` | The provider registry: `getProvider(name)`, `PROVIDER_NAMES`, `DEFAULT_PROVIDER` (`sleeper`). The only module outside a provider directory that imports one |
| `src/sleeper/provider.mjs` | Sleeper behind the provider interface: its descriptor (name, `capabilities`, `playerIdSpace`) and an instance bound to a client (`openLeague`, `fetchWeek`, `currentWeek`, `lookupLeague`, `normalizeWeek`) |
| `src/playerCache.mjs` | The one-day player-list cache rule (`cachedPlayers`, `createMemoryPlayerCache`), shared by both clients. No `node:` imports |
| `src/diskPlayerCache.mjs` | The CLI's player cache: `<dataDir>/cache/<key>.json` |
| `src/sleeper/client.mjs` | HTTP only. Retries, friendly errors, and the player file through the `playerCache` option |
| `src/sleeper/normalize.mjs` | Sleeper shapes → league concepts, including a saved week as WeekData (`normalizeWeek`) |
| `src/espn/provider.mjs` | ESPN behind the same interface, **experimental**. Two routes by `ESPN_ROUTE`: `import` (the default; reads pages the operator saved, contacts nothing) and `fetch` (opt-in; asks ESPN with the cookies). `docs/espn-data.md` is its contract |
| `src/espn/client.mjs` | HTTP only, the fetch route's. Sends `espn_s2` and `SWID` as a `Cookie` header to the ESPN host and nowhere else; scrubs them from every error. The player list goes through the `playerCache` option |
| `src/espn/urls.mjs` | Every ESPN address, node-free. The client requests them and `import-espn` lists them for the operator to save, so the two cannot drift |
| `src/espn/import.mjs` | The import route: validates saved pages (safe input at `ESPN_IMPORT_LIMITS`, JSON, league, season, shape) and refuses a stale league page |
| `src/espn/shape.mjs` | Shape guards: a response that does not match the documented shape throws `EspnShapeError`, naming the view and field |
| `src/espn/codes.mjs` | ESPN's numeric code tables (slots, stats, pro teams); an unknown ID throws |
| `src/espn/normalize.mjs` | ESPN shapes → league concepts, including a saved week as WeekData (`normalizeWeek`). ESPN field names stop here |
| `src/nflTeams.mjs` | The canonical NFL team codes and their aliases (`LA` to `LAR`, `OAK` to `LV`) |
| `src/league/players.mjs` | The player dictionary lookup and the one-line player description every edition prints |
| `src/league/draftCapital.mjs` | Draft capital from normalized traded picks and the league's draft status: who holds each pick, and whether it is still a future asset |
| `src/league/pairing.mjs` | Head-to-head pairing on a WeekData roster's `pairingKey` |
| `src/analysis/likelyToCount.mjs` | A best ball preview's players: each team's best legal lineup by points per game played this season. No `node:` imports |
| `src/analysis/bestBallStarters.mjs` | Who a best ball team's starters are in a report that looks past one week: the best legal lineup by points scored in the settled weeks, or not known, with the reason. `startersFor` is how `rosterWindow`, `byeExposure` and `fiveYearPlan` read a team's starters in any league. No `node:` imports |
| `src/tradeFit.mjs` | What a trade does to each side's projected lineup: who enters and leaves it, and whether it is a depth move. In a best ball league, the received players who are depth that can score instead |
| `src/analysis/lineup.mjs` | Which slots a player can fill (`canFill`, the only place that decides it), optimal lineup solving, and whether a bench player could legally have replaced a starter (`canReplaceStarter`) |
| `src/analysis/week.mjs` | Week facts and award candidates |
| `src/analysis/elimination.mjs` | Who is still alive in a guillotine league, and who was chopped when |
| `src/analysis/danger.mjs` | The chop line, survival margin and rolling floor for a guillotine league |
| `src/analysis/faab.mjs` | Remaining FAAB per survivor and the player pool each chop released, for a guillotine league |
| `src/analysis/transactions.mjs` | A transaction's grading context: each side's roster shape before and after, a claim's cost against budget, moved players' weekly points |
| `src/analysis/projectedRole.mjs` | A moved player's role ahead: his rest-of-season projection split where it changes level (`restOfSeasonProjection`), the players above him on today's depth chart (`depthChartAbove`), and whether his starts were all fill-ins (`contingentRole`). No `node:` imports |
| `src/analysis/rosterWindow.mjs` | Per-position age summaries, starter age, and season points by age band, for a dynasty roster |
| `src/analysis/pickCapital.mjs` | Future pick capital across the tradeable drafts: each held pick priced (projected Early/Mid/Late tier for the draft the standings decide, generic round value otherwise, unpriced when the market lists none), per season and summed, net against each team's own picks |
| `src/analysis/strength.mjs` | The team strength rating, 0 to 100 and relative to the league: `lineup`, `depth`, `market_value`, `age_window` and `draft_capital`, each ranked across the teams that have it and scored by rank, then weighted by `strength.<format>` in `config/rankings.yml` (set by the preset). A component the league cannot supply is in `unavailable` with its reason and the other weights are rescaled; nothing missing counts as 0. `src/pipeline.mjs#readStrength` feeds it saved weeks, the market and pick capital, and the editions in `STRENGTH_TASKS` carry it. Formula in `docs/editorial-model.md`. No `node:` imports |
| `src/analysis/fiveYearPlan.mjs` | One dynasty team's facts for seasons S to S+4: each player's age (today's age plus one a season) and stage on the editorial `age_curves` in `config/rankings.yml`, today's starters past their decline age and the share of their points from players before the cliff, picks held per draft (`unavailable` for a draft held, or one beyond every traded or priced draft: whether Sleeper issues it is not known, so it is never called "not issued"), and today's strength, standing and market value. No projected points, records or titles. No `node:` imports |
| `src/analysis/byeExposure.mjs` | The bye-week table (`parseByeWeekTable`), `byeWeekFor` and `upcomingByeExposure` |
| `src/analysis/standings.mjs` | Current seeds and standings order: wins (a tie is half a win), then points-for. `formatRecord` is how every record is printed: wins-losses, with -ties only when there are any. No `node:` imports |
| `src/analysis/playoffField.mjs` | The projected playoff field and the bubble that decides it |
| `src/analysis/bracket.mjs` | One playoff week off the saved brackets (`bracketWeek`): each game's seeds, matchup id and stakes, byes and whom they wait for, where each game sends its teams next, who is out, and what is not known. One week per round only (`playoffRoundType` 0); a losers-bracket game's stakes are `unknown`, unless the league declared that the bracket decides last place. Pure, no `node:` imports |
| `src/analysis/lastPlaceBattle.mjs` | The total-points battle for last place (`LAST_PLACE=bottom-two-total-points`): the two lowest seeds' totals over the playoff weeks, byes counted, who is behind, whether it is decided, and which week or score is missing. Pure, no `node:` imports |
| `src/analysis/lastPlaceGame.mjs` | Which losers-bracket game decides last place and which games lead to it, from the bracket's shape and the declared direction (`LAST_PLACE`), and whether a filled round shows the other scorer moved on. Pure, no `node:` imports |
| `src/rivalries.mjs` | The declared rivalries (`config/rivalries.yml`): parsing, limits through the safe-input rules, and each team resolved to a roster id through `src/teamIdentity.mjs`. No `node:` imports |
| `src/analysis/rivalry.mjs` | Two teams' head-to-head record from saved snapshots across every saved season (covered at the time, or fetched later), read through the store: record, total points, last meeting, streak and biggest margin, matched by roster id. Counts only settled weeks with both teams' sides saved, says which seasons and weeks that covers, names the seasons it does not, and is `unavailable` ("no meeting saved"), never 0-0, without a meeting. Pure, no `node:` imports |
| `src/tankWatch.mjs` | The tank-watch edition: its refusals (dynasty only, declared rule, start week) and the race/stakes/cliff/movement view of the projected draft order |
| `src/analysis/draftOrder.mjs` | The projected rookie draft order: each slot's original team and current owner, the cliff a bubble team's pick falls off, week-over-week movement |
| `src/tradePicks.mjs` | A traded pick at its projected slot for the trade report: slot, cliff, the board prospects around it, and what is still unknown |
| `src/fiveYearPlan.mjs` | The five-year-plan edition: its refusals (dynasty only; a missing, blank or over-long `--team`), `--team` resolved through `src/teamIdentity.mjs` (name now or before, manager username, roster id; unknown or ambiguous is refused, listing the teams), and the plan's facts as the compact view the prompt reads, one line per player across the seasons. No `node:` imports |
| `src/futureStock.mjs` | The future-stock edition: its refusal (dynasty only) and each team's age, production-by-age and priced pick capital, with held picks placed at their projected slot |
| `src/fantasycalc/client.mjs` | FantasyCalc trade values: query from the league's format and scoring, fetch, normalize. FantasyCalc field names stop here, as Sleeper's stop at `src/sleeper/` |
| `src/eliminationReport.mjs` | The elimination ledger as `doctor` prints it |
| `src/scoringReport.mjs` | The scoring-profile lines `doctor` prints |
| `src/lastPlace.mjs` | How a league decides last place (`LAST_PLACE`), as the line `doctor` prints. No `node:` imports |
| `src/inspect.mjs` | `inspectLeague` and `inspectLeagueFile`: one status report for `doctor` and the website. `format.detected` can be `guillotine` (a league Sleeper runs as Chopped); with nothing declared, the weekly editions are then the survival ones. `league.bestBall` is the provider's answer now, else the newest saved week's, else null. No `node:` imports |
| `src/storeCore.mjs` | The store's methods (raw, snapshots, rankings, predictions, market values, tank watch, imported league, and each recorded edition's whole reply) over a back end, and `createMemoryStore`. No `node:` imports |
| `src/leagueFile.mjs` | The league file: one versioned JSON file holding a league's history and settings, which the website and the CLI share ([The league file](#the-league-file)). Schema, validator, migration, the folder mapping both ways, and the stripping of people from saved ESPN pages. No `node:` imports |
| `src/keepWeeks.mjs` | `keepSettledWeeks`: the finished weeks and market values a build fetched, copied into the league's store ([Keeping the weeks a build fetched](#keeping-the-weeks-a-build-fetched)). No `node:` imports |
| `src/nextSeason.mjs` | `planNextSeason` and `applyNextSeason`: a league file moved to the league's next season ([Moving to the next season](#moving-to-the-next-season)). No `node:` imports |
| `src/nextSeasonFolder.mjs` | The disk half of `next-season`: what a move changes in a league folder, and writing it, the `.env` last |
| `src/seasonSummary.mjs` | `buildSeasonSummary` and the lines `season-summary` prints ([The season summary](#the-season-summary)). No `node:` imports |
| `src/lastSeason.mjs` | `readLastSeason`: the summary of the season before, cut to what one edition can use, with its teams matched to today's ([`prompt-design.md`](prompt-design.md#last-season)). No `node:` imports |
| `src/storylines.mjs` | The declared storylines (`config/storylines.yml`): parsing and limits; a refusal never repeats a line. No `node:` imports |
| `src/voice.mjs` | The declared voice (`config/voice.md`): a guide and up to three samples, read, checked and written; a refusal names the section and never repeats its text. Text the file could not read back (`<!--`, or a `## Sample` line inside a section) is refused. `voiceForPrompt` is what every edition's context carries ([`prompt-design.md`](prompt-design.md#the-declared-voice)). A surface passes it to `prepareEdition` as `settings.voice`: `{ guide, samples: [text] }`, as `loadConfig` and a league file's `settings.voice` give it, or null or absent when none is declared. No `node:` imports |
| `src/leagueFolder.mjs` | The disk half of `export-league` and `import-league`: reads a league folder's files (only those the mapping reads) and writes a league file's folder without overwriting anything |
| `src/store.mjs` | The file back end: `createStore({ dataDir })`, data/<kind>/<season>/<file>.json. The CLI makes it and passes it to `openLeague`; the pipeline never makes a store |
| `src/rankingGrades.mjs` | Ranking movement and prediction grading. Pure, no `node:` imports |
| `src/teamIdentity.mjs` | Which roster a published team name means, across renames |
| `src/asOfWeek.mjs` | A past week's league, for a rankings, preview or recap edition built after a later week is scored: records counted from the saved weeks through it (a preview's through the week before; where the league's `medianGame` is set, two results a week, the second against the median of the scores in the raw bundle, and a week with a score missing is left out), each roster as that week's matchup data lists it, no injury tag unless the week's own live snapshot saved one, and each roster under the name a live snapshot of the week recorded (else today's), with its other names and the weeks they were seen. `src/pipeline.mjs#readLeagueAsOf` reads it from disk. Market values, pick ownership and the strength rating are still today's. No `node:` imports |
| `src/catchUp.mjs` | Which missed editions `catch-up` builds: the weeks each of rankings, previews and recaps is missing (no recorded ranking, no recorded predictions, no recap prompt or saved recap), `--editions` and `--weeks` read, and the build order, oldest week first. Rankings chain, so without `--generate` only the oldest missing one is planned. No `node:` imports |
| `src/promptContext.mjs` | Assembles the model's facts and instructions. `catchUpLabel` is the line posted above an edition built for a past week (`Week 9 power rankings (catch-up edition)`): the prompt file tells the operator to post it first, and `--generate` prepends it to the finished posts |
| `src/generate.mjs` | Optional Anthropic / OpenAI call |
| `src/validate.mjs` | Post splitting, length checking, post formatting (`formatPost`, `looksCollapsed`) and the reply's JSON block (`extractJsonBlock`, `stripJsonBlock`) |
| `src/pipeline.mjs` | Opening the league, resolving and capturing a week, and the `read*` helpers over saved history |
| `src/options.mjs` | `EDITIONS` and `OPTIONS`, the descriptors both surfaces read: each edition's command, formats, whether its reply files a block for next week (`recordable`) or can be saved (`savesReply`, every edition), and whether it is forward-looking; each option's flag, values, default, help line, the editions it changes, and whether only the CLI offers it. `parseArgs` is built from them. No `node:` imports |
| `src/edition.mjs` | The steps of an edition, shared by the CLI and the website: `prepareEdition` (every refusal, open, resolve the week, capture, build the context and the prompt), `openLeagueOnSurface` (the league opened for a surface: `refuseCliOnly` first, so off the command line an ESPN league on `ESPN_ROUTE=fetch` is refused before any client exists; the CLI passes `surface: 'cli'`, and `fantasy-pressbox/core` exports it as `openLeague`) and `recordEdition` (file a reply's machine-readable tail when its edition has one, then keep the whole reply; it returns `true`, `'saved'` when there was only the reply to keep, or `false`). No `node:` imports, directly or through anything it imports |
| `src/cardFacts.mjs` | `buildCardFacts`: what the image cards need and the prompt does not carry (roster ids, points per game, ranks, structured trade items, picks matched across renames, and for the cover and awards cards the playoff round, byes, placings, next round, the total-points battle for last place and each award's team), for rankings, previews, recaps and trade reports. Plain JSON that `prepareEdition` returns beside `context`; it never enters the prompt, and an unknown fact is null. No `node:` imports |
| `src/replyCards.mjs` | `replyCards`: a short edition's reply read into image cards, with a note for each part it could not use. Rankings, previews, recaps and trade reports; every other edition is `unsupported`. A preview's or recap's post is matched to its game by both team names, and once one is, the opening makes a cover card and a recap's `AWARDS` post an awards card. A picks or byes post gets no card and no note. A trade report's post is matched by its `TRADE` number and its teams, and its letter grade is the one value read from the prose. Words come from the reply, whole; numbers come from `cardFacts` and the reply's JSON block. The contract is `docs/plans/image-cards.md`. No `node:` imports |
| `src/cli.mjs` | Commands and human-facing output: finds the league folder, calls `prepareEdition`/`recordEdition`, writes files, and makes the optional AI call. `--help` is built from the descriptors |
| `src/rooting.mjs` | The rooting report's platform-free half: `weightsFromOrder`, `buildRootingReport` and the written-down reasons a league is left out ([The rooting report](#the-rooting-report)). Pure, no `node:` imports, no prompt |
| `src/sleeper/rooting.mjs` | The rooting report's Sleeper half: a person's leagues by username, one league's teams, and each counted league's matchup turned into `buildRootingReport`'s input. Reached through `src/providers.mjs` |
| `src/rootingView.mjs` | The rooting report arranged for reading: `rootingView` (league letters, both sides first, groups Most / Some / A little), `renderRootingHtml` (one self-contained page, no script, no network) and `rootingBuiltAtText` (the build time in the reader's time zone). Pure; core exports all three |
| `src/rootingCommand.mjs` | The `rooting` command's words: reading `--leagues` and the order typed at the prompt, printing the report as plain text (grouped by `rootingView`, one line per player, leagues by letter), the repeat command and the `--html` file name. The command itself is in `src/cli.mjs` |
| `src/core/index.mjs` | The `fantasy-pressbox/core` browser entry. Re-exports only; `tests/core-purity.test.mjs` fails if anything it reaches imports `node:` or the AI call |
| `src/welcome.mjs` | How the CLI talks someone through starting: the command line its advice prints (global install, npx, a project's node_modules, or a clone), the banner, the getting-started steps and the weekly routine |

## Domain concepts

`League`, `Team`, `Player`, `WeekData`, `DraftCapital`, `Matchup`,
`Transaction`, `WeeklySnapshot`, `Ranking`, `Prediction`, `Award`, `Format`.

A provider's fields normalize into these rather than leaking through the
application. `roster_id` and `fpts_decimal` are not concepts; they are one
provider's storage details. `tests/provider-boundary.test.mjs` enforces this
(see "Adding another platform").

The shapes a provider hands back:

- **League**: the normalized league (season, format, scoring profile, draft
  status, `lastScoredWeek`, and so on), tagged with `provider`, the name of
  the provider it came from. ESPN's (`src/espn/normalize.mjs`) also carries
  `waiverType`, `playoffSeeding`, `tradeDeadlineDate` and `format.keeper`, and
  holds null wherever ESPN reports nothing (`docs/espn-data.md`). `medianGame`
  is true when each team also gets a weekly result against the league's median
  score, so a record counts two results a week and is never a number of games.
  The context's league block says so, in such a league only. ESPN's is false.
  `bestBall` is true when lineups set themselves after the games
  (`docs/best-ball.md`). It is a field of the league and not of `format`: a
  best ball league is also dynasty, redraft or guillotine, and every prompt
  prints `format` whole. `doctor` names it on its Format line, and
  every edition's context says it in words (`bestBall`). ESPN's is false.
  `tradesOff` and `pickupsOff` are true when the league has switched trades, or
  waiver claims and free-agent pickups, off (see "Moves switched off"). ESPN's
  are false.
- **Team**: a roster joined with its manager, from `normalizeTeams`. On ESPN
  `manager` is absent unless the member's `displayName` is sent.
- **Player**: the normalized player dictionary, built once per run from the
  provider's player file (`normalizePlayers`). Lookups and the one-line
  description go through `src/league/players.mjs`.
- **DraftCapital**: `{ tradedPicks }`, each pick as `{ season, round,
  originalRosterId, ownerRosterId, previousOwnerRosterId }`.
  `src/league/draftCapital.mjs` reads only these and the league's `season` and
  `draftStatus` (`pre_draft`, `drafting` or `complete`).
- **WeekData**: one week, below.

A provider also declares `capabilities` (`futurePicks`, `taxi`, `guillotine`,
`lastScoredWeek`, `seasonPotentialPoints`, `playerAge`, `managerNames`,
`scoringDefaults`, `playerStats`, `playerProjections`, `brackets`). Callers read them, as `hasEliminations` and
`hasFutureDraftCapital` in `src/format.mjs` and the week resolution in
`src/pipeline.mjs` do, rather than assuming a platform. `playerIdSpace` names
the ID space the provider's players use.

The capability gates work at two levels:

- An edition that needs a capability (`EDITION_CAPABILITIES` in
  `src/format.mjs`: future picks for `tank-watch`, `future-stock` and
  `five-year-plan`,
  guillotine for the survival editions) is refused by
  `refuseEditionWithoutCapability`, naming the reason. `prepareEdition` runs it
  before the provider is contacted and again with the opened league, and
  `buildContext` runs it a third time. A declared guillotine on a provider
  that cannot run one refuses every edition.
- A context fact the provider cannot supply is left out, absent rather than
  null, and `describeMissingContext` (its `describeProviderGaps` sibling) adds
  an `unavailable` entry saying what not to say: season potential points,
  taxi, keeper designations, bids under rolling waivers, player age, the
  playoff seed when the league does not seed on wins then points for, manager
  names, scoring defaults, and the contents of a trade sent without them. A
  Sleeper league declares every capability and reports none of those fields,
  so it gets none of these entries.

A week is read as **WeekData** (`provider.normalizeWeek`; Sleeper's is in
`src/sleeper/normalize.mjs`, ESPN's in `src/espn/normalize.mjs`):

- `rosters`: `{ rosterId, playerIds, starterIds, starterPoints, playerPoints,
  points, pairingKey }` per roster. `starterIds` lines up with the league's
  starting slots, and null is an empty slot. Two rosters sharing a
  `pairingKey` are opponents (`src/league/pairing.mjs`). `points` is the
  team's score as the provider reports it, never a sum of its players.
  - A provider that may report no points for a player (ESPN) also lists
    `noPointsIds` and `byeIds`. A player in `noPointsIds` has no key in
    `playerPoints` and null in `starterPoints`; `analyzeWeek` gives him null
    points, never 0. If he is also in `byeIds` (the bye table says his NFL
    team had no game) he is flagged `onBye` and counts 0 for the optimal
    lineup. Any other player without points makes that team's optimal lineup
    and lineup efficiency unknowable, so they are left out of its record and
    `pointsUnreported` names the players. A roster without these lists
    (Sleeper's) reads a missing value as 0, as it always has.
    `reportedPoints` and `reportedOnBye` in `src/analysis/week.mjs` are the
    one reading of this rule, and every other reader of a roster's points
    uses them: a trade or waiver grade's week-by-week history shows such a
    week as `points: null` (with `onBye`), its points per game leaves the
    week out rather than counting 0, the roster window counts it in
    `startsWithoutPoints` instead of its totals, and a released pool lists
    the player with null points.
- `transactions`: `normalizeTransactions` output, with `moves` and `sides`.
  An ESPN trade whose contents ESPN did not send has `contentsUnknown: true`
  and no moves or sides.
- `bids`: `{ playerId, rosterId, week, amount, outcome, type, transactionId }`,
  won and lost. FAAB only: a rolling-waiver league has none.
- `multiWeekMatchup`: `{ matchupPeriod, weeks }`, only when the week's
  matchup spans more than one NFL week (ESPN). The rosters' `points` and
  `pairingKey` are then null, because the provider's score is the whole
  period's. `captureWeek` does not analyze such a week, because `analyzeWeek`
  would read every null as 0. Its snapshot keeps the marker in place of an
  `analysis`. Every edition that reads the week's analysis refuses it, naming
  the reason (`refuseMultiWeekMatchup` in `src/edition.mjs`): preview, recap,
  rankings and grade. A preview whose previous week is such a week leaves
  last week's results out and warns.
- `brackets`: `{ winners, losers }`, only in a playoff week of a provider with
  the `brackets` capability (Sleeper). Each is a list of bracket games
  `{ bracket, round, match, slots, winner, loser, place }`
  (`normalizeBracketRow`), as the brackets stood when the week was fetched.

`normalizeWeek` is handed the season's bye table as a function and reads it
only if it needs it, so a Sleeper week never touches it.

The raw bundles under `data/raw/` are saved as the provider returned them,
tagged with that provider, and normalized on read, so a league folder written
before WeekData existed needs no migration.

### Format

What kind of league this is — `dynasty`, `redraft` or `guillotine` — as opposed
to how it scores. The two are orthogonal and are modelled separately:

```json
{
  "type": "guillotine",
  "source": "declared",
  "declaredType": "guillotine",
  "detectedType": "redraft",
  "scoring": {
    "superflex": true,
    "reception": {
      "base": 1,
      "tier": "full PPR",
      "byPosition": {
        "RB": { "perCatch": 1, "bonus": 0 },
        "WR": { "perCatch": 1, "bonus": 0 },
        "TE": { "perCatch": 1.5, "bonus": 0.5 }
      },
      "premiumPositions": ["TE"]
    },
    "passing": { "touchdown": 6, "pointsPerYard": 0.04, "yardsPerPoint": 25, "interception": -2 },
    "nonDefault": [{ "key": "bonus_rec_te", "value": 0.5, "default": 0 }],
    "isDefault": false
  }
}
```

Format has to be **declared as well as detected**. Sleeper reports enough to
recognise dynasty (`settings.type == 2`, or a taxi squad), redraft, and the
guillotine leagues it runs itself (Chopped: `settings.type == 3` with
eliminations on). A guillotine league run by manual commissioner action, or a
Chopped league with eliminations off, still looks like an ordinary head-to-head
league (`UNDETECTABLE_LEAGUE`). So a declaration always wins, detection is the
fallback, and `source` records which happened so `doctor` can tell the user
whether the tool was told or guessed. When the declaration overrides a detected
guillotine, `prepareEdition` logs one warning naming both
(`describeOverriddenGuillotine`) and builds what was declared.

A Chopped league covered before it was detected has weeks saved as `redraft`:
no ledger, and no scores for a team that was not paired. Those snapshots are
never rewritten. `snapshotInFormat` in `src/pipeline.mjs` reads such a week
again from its raw bundle each time a guillotine league needs it.

A misspelled declaration is refused at config load, listing the valid values.
Silently defaulting would mean the wrong coverage with nothing to show for it.

The taxonomy lives in `src/format.mjs` and knows no provider's field names;
detection from Sleeper is `detectFormatType` in `src/sleeper/normalize.mjs`.

#### Formats that play no matchups

A guillotine league scores each roster on its own and eliminates the lowest. In
one run by hand on an ordinary Sleeper league the API still reports pairings, and
those pairings mean nothing. (In a league Sleeper runs as Chopped, every team has
a `matchup_id` of its own, so nobody is paired.)

They are **discarded, not ignored**. `hasMatchups(format)` in `src/format.mjs` is
the single answer to whether the pairings are real, and two places act on it:

- `analyzeWeek` never pairs them. Each roster's week is scored alone, and the
  `opponent`, `opponentPoints`, `result` and `margin` fields are absent from the
  record rather than set to `null` — an absent field cannot be printed, a null
  one invites a guess. The head-to-head awards (blowout, closest game, highest
  losing score) are not computed at all.
- `buildContext` emits no `games`, no `upcomingMatchups` and no win-loss record
  in a week view, filters the matchup-only awards out of `editorial.awards`, and
  adds an `unavailable` entry telling the model that matchups are not a concept
  in this league.

The reasoning is the project's first rule: the JSON context block is
authoritative, so anything in it may be printed. A matchup that reached it would
be a false fact with the tool's own authority behind it.

#### Refusing preview and recap outright

Stripping matchup fields is not enough on its own for `preview` and `recap`:
both editions are *about* a game, so a guillotine league leaves them with
nothing to describe, not just fewer facts to describe it with. Rather than
generate a thin, confused edition, both commands refuse outright.

Two lines of defence:

- `refuseOrdinaryEditionInGuillotineLeague` in `src/edition.mjs` runs twice in
  `prepareEdition`, as `refuseTankWatch` does. A declared format
  (`config.leagueFormat`) is refused before the provider is contacted. The
  resolved `league.format.type` is checked once the league is open, before a
  week is captured or a file written. With nothing declared, the first check
  refuses nothing. `catch-up` has the league open when it plans its editions,
  so it reads the resolved format too.
- `buildPrompt` in `src/promptContext.mjs` checks again against the resolved
  `context.league.format`, in case some other caller reaches it directly and
  skips the CLI guard.

Both name the edition that replaces the one refused (`survival-preview`,
`chop-recap`), and both have shipped (see below). The refusal asks `TASKS`
which is which rather than carrying its own claim, so the message would stop
saying "not shipped yet" the week a future replacement lands, instead of
going stale.

`rankings` is refused too, but for a different reason and on a different
test — see "The survival rankings" below. It is not matchup-shaped; a power
ranking judges rosters, not games. What it cannot survive is a field that
shrinks.

#### The survival preview

The forward-looking edition a guillotine league gets in place of the matchup
preview. `prompts/survival-preview.md` is registered in `TASK_PROMPTS` as
`survival-preview`, and `src/cli.mjs` exposes it as its own command.

It is guarded in both directions, mirroring the matchup guard exactly:
`refuseSurvivalEditionWithoutEliminations` in `src/edition.mjs` refuses it before
the provider is contacted for a league declared as another format, and once the
league is open for one whose resolved format is not guillotine. `buildPrompt`
refuses again from the resolved format via `ELIMINATION_ONLY_TASKS`. So an
undeclared league that is not guillotine is read once before its refusal, and
no week is captured or file written.

Its facts are the ones the format actually turns on, and all of them come from
analysis that already existed:

| Context key | Built by | Why |
|---|---|---|
| `dangerBoard.lastCompletedWeek` | `src/analysis/danger.mjs` | the score it took to survive, and by how little |
| `dangerBoard.floors` | `src/analysis/danger.mjs` | the number that predicts danger — a team dies on its bad weeks |
| `byeExposure` | `src/analysis/byeExposure.mjs` | a bye cluster is a genuine elimination risk here |
| `faabMarket` | `src/analysis/faab.mjs` | who can afford the next roster to hit the wire |
| `standings`, `eliminationHistory` | `src/analysis/elimination.mjs` | the field still alive, kept apart from the field that is gone |

Two filters in `dangerBoardView` (`src/promptContext.mjs`) are load-bearing:

- **The week being previewed never sets the chop line.** `buildDangerBoard`
  already skips a week that was not played, but a week *in progress* counts as
  played — Sunday afternoon has real points on the board — and a chop line
  drawn under a third of a week's scores is wrong in the most convincing way
  available. So the view drops every week at or after the one being previewed,
  and `unavailable` carries a `chopLine` entry when that leaves nothing.
- **Floors cover only the survivors.** `rollingFloor` deliberately reports
  every roster that ever scored, but this edition reads the list worst-first as
  "who is in danger". A chopped team's floor is the worst in the league almost
  by definition — it is why they went — so leaving one in puts an eliminated
  team at the top of the list of teams to watch. `lastCompletedWeek.scoringOrder`
  is *not* filtered: the team chopped in that week belongs in that week's
  record, sitting on the line it failed to clear. History is not rewritten.

**The called shot is a chop, not a winner.** A format with no games has nothing
to pick the winner of, so the machine-readable block names the team expected to
go out:

```json
[{ "week": 3, "predicted_chop": "Bye Week Blues", "reasoning": "lowest floor, three starters on bye" }]
```

`recordBlock` files it through the same `store.savePredictions` path a matchup
preview uses, and `gradePredictions` tells the two shapes apart by their own
fields (`predicted_chop` versus `predicted_winner`) rather than by the league's
format — by grading time the record already says which it is, and reading that
off the record keeps a mixed file from being scored against the wrong rule.

A called chop is graded against the elimination ledger, the only thing in this
project entitled to say a team was chopped. **A week the ledger has not settled
is left ungraded, never scored wrong.** That is the ordinary Monday state of a
guillotine league — the scores are in but the commissioner has not processed
the chop, or two teams tied for lowest — and marking those wrong would both
invent a result and punish a correct call for a commissioner's timing. `grade`
prints the ungraded rows with their reason rather than skipping them, so a
prediction never silently vanishes from its own grading.

**Ranking weights are asked for only by editions that rank.** `RANKING_TASKS`
in `src/promptContext.mjs` is the list that asks, and `resolveRankingWeights`
refuses a format with no set of its own rather than borrowing another's — so
resolving one for every edition would have blocked the survival preview on a
decision it never reads. That mattered while `weights.guillotine` did not yet
exist; the list is still worth keeping narrow, because the refusal it gates is
still loud.

#### The chop recap

The backward-looking edition a guillotine league gets in place of the matchup
recap. `prompts/chop-recap.md` is registered in `TASK_PROMPTS` as `chop-recap`,
and `src/cli.mjs` exposes it as its own command. It shares `prepareEdition`'s
recap/rankings/postseason path in `src/edition.mjs` rather than getting a branch of
its own — the only thing that path does differently for it is also read the
danger board, which a plain recap has no format-fact to want.

Guarded exactly like the survival preview, in both directions: guillotine
refuses `recap` and points at `chop-recap` (`refuseOrdinaryEditionInGuillotineLeague`),
and any other format refuses `chop-recap` and points back at `recap`
(`refuseSurvivalEditionWithoutEliminations`, generalised to both directions via
`ORDINARY_EDITION_FOR` — the reverse of the `GUILLOTINE_EDITION_FOR` map the
first guard already used, built once so the two guards can never name
different commands for the same pair). `buildPrompt` in `src/promptContext.mjs`
refuses again from the resolved format, the same second line of defence every
other elimination-only edition carries.

**The one fork this task adds to code the survival preview already owns:**
`dangerBoardView` (`src/promptContext.mjs`) computes `lastCompletedWeek` from
weeks strictly before `beforeWeek`. A survival preview is *about* a week that
has not been played, so it passes `beforeWeek: week` — excluding that week is
the whole point, since its scores do not exist yet. A chop recap is *about*
the week that just finished, and that week's own chop is the fact the edition
exists to report, so it passes `beforeWeek: week + 1` instead — landing
`lastCompletedWeek` on the week being recapped rather than the one before it.
`FORWARD_LOOKING_TASKS` (`src/promptContext.mjs`, read by `src/options.mjs` for
the same `resolveWeek` offset decision rather than duplicated) is what
`buildContext` asks to choose between the two.

Nothing else about the danger board changes: `lastCompletedWeek.scoringOrder`
still carries the team that was just chopped, sitting on the line at a margin
of exactly zero — the same "history is not rewritten" rule documented under
the survival preview above is what makes "who nearly went" (the smallest
nonzero margin) and "who went" (the zero) both readable off one array. The
released pool a chop recap reports is the `releasedPools` entry whose `week`
matches the context's own `week`; the ones before it are older chops, not this
week's news, and the prompt file is what tells the model to tell them apart.

**`survivorCount` is stated, not counted.** `context.survivorCount` is set
directly from `eliminationLedger.survivorCount` (falling back to the full
roster when no ledger ran) rather than left for a model to infer from the
length of `standings` — the one number a chop recap's headline has to get
exactly right, computed the same way `pointsLeftOnBench` and every other
model-facing number in this project already is.

**Grading reuses the survival preview's own mechanism.** A chop recap's
`previousPredictions` comes from the identical `gradePredictions` call a plain
recap already makes — `gradeChopPrediction` (`src/rankingGrades.mjs`) tells a called
chop apart from a called game by its own fields, not by the caller's task, so
nothing here needed to change for the called shot a survival preview makes the
week before to come back gradeable the week after.

#### The survival rankings

The power ranking a guillotine league gets in place of `rankings`.
`prompts/survival-rankings.md` is registered in `TASK_PROMPTS` as
`survival-rankings`, and `src/cli.mjs` exposes it as its own command. Like the
chop recap it shares `prepareEdition`'s recap/rankings path, and like the chop
recap it is backward-looking — it ranks after a week that has been played.

**Why the ordinary edition could not be reused.** `prompts/weekly-power-rankings.md`
ranks on starting lineup, dynasty value, depth, quarterback, future draft
capital and flexibility, and tells the model to rank every team from 1 to N.
Three of those are wrong here at once: future draft capital does not exist for
a team whose season can end on Sunday, dynasty value is irrelevant when the
season ends the week you are chopped, and "every team from 1 to N" is a field
that shrinks. The dominant factors in this format are none of the six — they
are weekly floor, bye-week exposure and FAAB ammunition.

**The weight set is the inversion, written down.** `weights.guillotine` in
`config/rankings.yml` leads with `weekly_floor` (0.40) and carries
`bye_exposure` and `faab_remaining`, which no other set has. It has no
`dynasty_value` and no `future_draft_capital` — not weighted low, absent, the
same way the redraft set expresses the same idea. There is no
`contender_viability` either: the only way to contend in this format is to
still be in it.

**Only the field still alive is ranked.** `survivingTeams` in
`src/promptContext.mjs` is the one answer to who is in the league, shared by
`survivalStandingsView` and the ranking branch of `buildContext`. A chopped
team is removed from `context.teams` entirely rather than sorted to the bottom:
left in the list it is a team a model can rank, cite, or write about in the
present tense. Where it does belong is `context.eliminationHistory`, in the
week it went. `rosterView` also drops `record` **and** `pointsAgainst` for a
format without matchups, applying to the season the rule
`survivalStandingsView` already applied to a compact standing — points against
are somebody else's points, and there is no somebody else here.

A survival ranking gets no `context.standings`. Its `teams` already carries
every survivor's points, and the order it publishes *is* the output; a second
ordering sitting in the context is an invitation to print that one instead.

**Two guards, in both directions, keyed on the field rather than on matchups.**
`GUILLOTINE_EDITION_FOR` in `src/edition.mjs` gains `rankings: 'survival-rankings'`,
so `refuseOrdinaryEditionInGuillotineLeague` and
`refuseSurvivalEditionWithoutEliminations` pick the pairing up from the same
map the other two editions use. `buildPrompt` carries the second line of
defence as `FIXED_FIELD_RANKING_TASKS` — the three ranking editions written for
a league whose field never shrinks.

**Adding `weights.guillotine` removed a guard, so one had to be put back.**
Before this edition existed, every ranking in a guillotine league failed at
`resolveRankingWeights`, because no set existed to resolve. Shipping the set
turned that loud failure into a silent success for `preseason-rankings` and
`postseason`, which have no guillotine version of their own — a preseason
ranking would have been steered by a floor nobody has yet, and a postseason
ranking describes a postseason this format does not have.
`GUILLOTINE_REFUSAL_BECAUSE` in `src/edition.mjs` refuses both by name — it is the
list of what a guillotine league cannot run *and* the reason for each, kept
together so a task cannot be refused without an explanation or explained
without being refused. The refusal is a decision now, not a side effect of a
missing config key.

**Bye exposure is re-read rather than taken from the capture.** `captureWeek`
computes exposure from the week it captured, which is right for a survival
preview (the week it is about has not been played). A survival ranking is about
a week that *has* been played, so those byes are history — counting them would
report the past as risk and push a genuinely upcoming week off the end of the
report. `readByeExposure` therefore takes `fromWeek` separately from
`throughWeek`: how far the ledger knows is not the same question as which week
the risk starts in. It still fetches nothing.

**The rank emoji table now runs to 18.** A guillotine league normally starts
with one team per NFL regular-season week, and `rankEmoji` (`src/settings.mjs`)
repeats the last entry past the end of the table — so a twelve-entry default
printed the same emoji for ranks 13 through 18 and the bottom of the table
stopped meaning anything. The first twelve entries are unchanged, so a 12-team
league prints exactly what it always did. `config/editorial.yml` and
`DEFAULT_EDITORIAL` in `src/settings.mjs` both carry the table and must stay in
step; the file is what a real run reads, the constant is only the fallback for
a missing one.

#### The elimination ledger

In every other format the set of teams is fixed from the draft to the final
week. In a guillotine league it shrinks, and "who is still in this league" is
the question every edition is built on — get it wrong and the publication
reports on teams that are not in the league any more.

In a league Sleeper runs as Chopped, each chopped roster carries its week
("Chopped leagues" in `docs/sleeper-data.md`). In a league run by hand nothing
is reported: each week the commissioner removes the chopped team's owner and
force-drops its players to the waiver pool. So `buildEliminationLedger` in
`src/analysis/elimination.mjs` settles each week by the first of these it has:

| | Where it comes from | When it is used | Why it can be wrong |
|---|---|---|---|
| **declared** | `eliminations:` in `config/guillotine.yml`, a week → team map the operator maintains | always | nothing about it goes stale |
| **reported** | the team's `choppedWeek`, the week Sleeper says it was chopped | only when the league's `providerChops` is `reported` | not posted until after the week's last game |
| **derived** | the lowest scorer among the teams still alive that week, *confirmed* by that roster now being ownerless or unable to field a lineup | only when Sleeper reports no chops (`providerChops` `off` or null) | both halves need a human to have done manual work promptly and correctly |

Four rules follow, and they are the whole design:

- **A declaration always wins.** `doctor` prints the ledger it produced and,
  when there is no declared one and Sleeper reports no chops, says plainly that
  every week in it was a derivation.
- **Where Sleeper reports chops, none is worked out from scores.** A played week
  it has not posted is `unresolved`. A team chopped after the ledger's last week
  is alive in it, with no warning, so a past week reads as it did then. Teams
  sharing a `choppedWeek` all go out that week: the week's record has the first
  as `eliminated` and the rest as `alsoEliminated`.
- **A disagreement is reported, never swallowed.** It means one of the two is
  wrong, and nothing in the numbers says which. The warning names both teams and
  the week.
  - The file against Sleeper: the file wins for that week. Sleeper's team stays
    alive unless the file has it in another week. A team the file puts in one
    week is not chopped in the different week Sleeper gives it.
  - Sleeper against the scores: Sleeper's team is used. A tie for lowest that
    includes it is not a disagreement, because Sleeper breaks ties on season
    points.
  - The file against the scores: the file wins, as before.
- **A week nothing settles is `unresolved`, with its candidate named.** That is
  the state of every guillotine league every Monday, and it is not an error. An
  edition that says "we do not know yet who was chopped" is recoverable; one
  that names the wrong team is not, because in this format the error compounds
  — every later week is then judged against the wrong field.

Where Sleeper reports no chops, a tie for lowest is also `unresolved`: the lowest scorer is not a fact when two
teams share the score. Before any week has been played the chop signature is
not read at all, because every roster is empty in the preseason and reading it
then would eliminate the entire league in week 1.

`captureWeek` writes the ledger into the week's snapshot beside the scores. The
field a week was judged against is as much a part of that week's record as the
points are, and it obeys the same rule: **history is not rewritten.** For a
format where nobody is eliminated the `elimination` key is *absent* from the
snapshot rather than `null` — the same reasoning as the matchup fields above.
`hasEliminations(format)` in `src/format.mjs` is the single answer to whether
the question applies, so no module repeats a `=== 'guillotine'` check.

The ledger stores the full roster plus the ordered history rather than a
survivor list per week; `survivorsAt(ledger, week)` answers for any week from
those two, without writing eighteen names out eighteen times in every snapshot.

#### Survivor standings, not win-loss standings

`buildContext` in `src/promptContext.mjs` has a season-long team view for two
different purposes — `context.teams`, the full roster picture rankings
editions judge, and `context.standings`, a compact leaderboard — and both are
format-aware for the same reason the week view is: a guillotine league's
Sleeper-reported win-loss record comes from matchups nobody played, so it is
not a fact, and nothing downstream may cite it.

- `rosterView` (feeding `context.teams`) omits `record` whenever
  `hasMatchups(format)` is false — the same `includeRecord` treatment
  `teamWeekView` already applies to a single week's record, applied here to
  the season's.
- For `hasEliminations(format)` (currently just guillotine), `context.standings`
  is built by `survivalStandingsView` instead of the ordinary wins-then-points
  sort: teams still alive, ranked purely by `seasonPointsFor`. Neither `record`
  nor `pointsAgainst` appears — both are opponent-shaped facts, and this format
  has no opponents.
- A chopped team is not sorted to the bottom of `context.standings`; it is
  removed from it entirely. `eliminationHistoryView` builds a separate
  `context.eliminationHistory` list — `{ team, week }` per chop, in week order
  — from the same `eliminationLedger.history` the elimination ledger produces,
  so a model can never mistake a team that is no longer in the league for one
  still competing. It is present as `[]` rather than absent when nobody has
  been chopped yet: an empty list is a fact ("nobody chopped so far"), while an
  absent key would be indistinguishable from "not tracked in this edition".

`eliminationLedger` reaches `buildContext` as a plain parameter — `prepareEdition`
passes through the same ledger `captureWeek` already attached to the week's
snapshot, so nothing downstream builds its own copy.

#### The danger board

Cumulative points (above) say who is winning the season; they say nothing
about who nearly died *this week*, which is the fact a guillotine edition is
actually built to report. `src/analysis/danger.mjs` answers that from the same
weekly scores `elimination.mjs` already reads:

- `weekDanger` takes one week's scores and the elimination ledger (to know who
  was still alive *entering* that week) and returns the week's scoring order —
  highest points first, the same convention as `analyzeWeek`'s `scoringOrder`
  — with each team's `marginAboveChopLine` attached. `chopLine` is the lowest
  score among that week's contenders; `survivalMargin` is the gap between it
  and the next-lowest score, i.e. how close the team that survived came to not
  surviving. A roster Sleeper still returns a score for after it has been
  chopped cannot pollute either number: the ledger says it was not a
  contender, so its score is filtered out before the sort. A week with fewer
  than two contenders (the field already has its champion) reports `null` for
  both rather than a number that would misstate the guaranteed-safe case as
  some kind of margin.
- `rollingFloor` reduces each team's played weeks to its **lowest** and
  **median** score. Ceiling is not tracked — floor is the number that keeps a
  roster alive in this format, not the one that wins it a week — and the list
  is sorted worst-floor-first, the team the coverage should be watching
  hardest.
- `buildDangerBoard` combines both across the weeks supplied, skipping weeks
  that were not played or that resolved to fewer than two contenders.

`captureWeek` computes the elimination ledger and the danger board from the
identical `weeks` array — the danger board is built *from* the ledger it was
computed alongside, so a roster chopped this week never sets or clears this
week's chop line — and writes both into the snapshot. `danger` is absent from
the snapshot for a format with no eliminations, the same "absent key, not
null" rule the `elimination` key follows. `readDangerBoard` in
`src/pipeline.mjs` mirrors `readEliminationLedger`: it rebuilds the board from
weeks already on disk and fetches nothing, for `doctor`-style checks.

#### The FAAB market

The waiver market IS the story in a guillotine league — every chop dumps a
full roster of talent onto the wire at once, unlike the trickle of cuts an
ordinary league sees. `src/analysis/faab.mjs` answers two questions:

- **`faabBalances`** — what each surviving team has left of the league's FAAB
  budget, and what it has spent so far. `league.waiverBudget` and
  `team.waiverBudgetUsed` (`src/sleeper/normalize.mjs`) are already exactly
  these facts; the only work here is the subtraction, and restricting the
  result to `ledger.survivors` the same way `weekDanger` restricts contenders
  — an eliminated team has no more waivers left to win. A league that never
  set a budget reports `remaining: null` rather than a subtraction against
  nothing.
- **`releasedPool`** — the player pool one elimination dumped onto the wire,
  attributed to the team that was chopped. Sleeper keeps no history of a past
  roster (the same limitation `elimination.mjs` documents), so this cannot be
  reconstructed by diffing today's now-empty roster against anything. What
  *does* survive is that week's own matchup entry — Sleeper scores a week
  against the roster as it stood when the week was played, before a
  commissioner force-drops it afterward — and its players (`src/storeCore.mjs`'s
  raw bundle, saved the moment the week was fetched, read back as a WeekData
  roster) are the full squad, bench included. A week whose raw bundle was never saved reports
  the gap explicitly (`note`), rather than an empty pool that would look the
  same as "this roster released nothing".
- **`buildFaabMarket`** combines both, and attaches any winning FAAB bid
  already placed on a released player: `waiverBidsFor` matches WeekData's
  won bids to one specific player id instead of turning them into prose
  lines. A released player can be claimed any week from the chop onward, not
  only the week it happened, so every later week's bids are searched, not
  just the chop week's own.

`captureWeek` computes the FAAB market from the elimination ledger it just
built, using `store.loadRawThrough` to pick up every earlier week's raw
bundle already on disk (including the one just saved for the current week —
no second fetch), and writes it into the snapshot as `faab`, absent rather
than `null` for a format with no eliminations, the same rule `elimination`
and `danger` both follow. `readFaabMarket` in `src/pipeline.mjs` mirrors
`readEliminationLedger`/`readDangerBoard`: it rebuilds the market from weeks
already on disk and fetches nothing.

`faabMarketView` in `src/promptContext.mjs` is where a released player id
becomes a line a model can read — `src/analysis/faab.mjs` deals only in ids
and numbers, the same split `rosterView` already makes for a team's own
roster — and reaches `context.faabMarket` the same way `eliminationLedger`
reaches `context.standings`: as a plain parameter `prepareEdition` passes
through from `captureWeek`'s own result, so nothing downstream builds a
second copy.

#### Bye-week exposure

A bye week is not a Sleeper field. The full cached `/players/nfl` dictionary
(12,000+ players) has no field resembling one at any nesting level — checked
directly rather than assumed — and Sleeper has no schedule or bye-week
endpoint either. A bye is the *absence* of a game, so the only honest source
is the real NFL schedule.

`scripts/fetch-bye-weeks.mjs` reads nflverse's schedule (`games.csv` from the
nflverse-data `schedules` release, published under CC BY 4.0) once per season,
either downloaded or from a local copy passed as an argument. It keeps the
regular-season (`REG`) games of weeks 1-18 and writes a reviewable, committed
`config/bye-weeks.<season>.yml`: 32 teams, each with exactly one bye week. It
refuses to write a table that does not come out to exactly that shape, and it
resolves the mapping gotchas that would otherwise silently corrupt the count —
nflverse spells the Rams `LA` where Sleeper (and this table) says `LAR`
(mapped in `src/nflTeams.mjs`; an unknown code is refused), and Sleeper still
carries the retired `OAK` code on old players, aliased here to `LV`. The
generated header credits nflverse, links the licence and notes the changes
(reduced to each team's bye week, codes mapped), as CC BY 4.0 requires. Nothing
at runtime calls out: the table is 32 static rows that do not change once the
schedule is published, so putting a third-party feed on the critical path of
every edition would buy nothing and risk everything. ESPN's scoreboard is not
used: the Terms of Use bar reading it with a script.

`src/analysis/byeExposure.mjs` reads that committed table, never the network:

- **`parseByeWeekTable`** validates a parsed table and folds it into one
  `team -> week` lookup, with every alias resolved into the same lookup the
  real teams live in — looking up `OAK` and looking up `LV` return the
  identical week, so nothing downstream special-cases a stale code. It mirrors
  `parseDeclaredEliminations` (`src/analysis/elimination.mjs`): every
  complaint is about a hand-edited or broken-generator file, so every one of
  them stops the run rather than silently reporting a partial table — a team
  that looks like it never has a bye is exactly the kind of wrong fact this
  project refuses to print. `byeWeekTable` in `src/assets.mjs` (`loadAssets`) is
  the one place that turns a season number into a file path and calls it; there is no
  fallback default the way `config/guillotine.yml` has one, because "no table
  found" cannot honestly default to "nobody has a bye" — a season without its
  table yet is refused loudly, naming `scripts/fetch-bye-weeks.mjs` as the
  fix, the same way `resolveRankingWeights` refuses a format with no weight
  set rather than guessing.
- **`byeWeekFor`** looks up one starter's NFL team. An abbreviation the table
  does not recognise — a gap, not a real "no bye" — is refused rather than
  read as zero exposure, for the same reason the table's own generator
  refuses to ship a partial one.
- **`upcomingByeExposure`** is the forward-looking report itself: for each
  team still alive (`ledger.survivors`, the same convention `weekDanger` and
  `faabBalances` already follow), how many of its *current* rostered starters
  (`team.starterIds`, not the full roster) land on a bye in each of the next
  few weeks. It reads the roster's current starters rather than a played
  week's Sleeper matchup entry — this is a report about weeks that have not
  happened yet, so there is no per-week starter list to read. A best ball
  league's current starters are a placeholder: see "Best ball weeks".

`src/pipeline.mjs#captureWeek` computes it alongside `danger` and `faab`, from
the identical elimination ledger, and writes it into the snapshot as
`byeExposure` — absent rather than `null` for a format with no eliminations,
the same rule every guillotine-only key in the snapshot follows.
`readByeExposure` mirrors `readDangerBoard`/`readFaabMarket`: it rebuilds the
report from weeks already on disk and fetches nothing over the network (the
bye-week table is a local file read, not a fetch).

### Scoring profile

`format.scoring` is built by `deriveScoringProfile` in
`src/sleeper/normalize.mjs`. `league.scoring` keeps Sleeper's raw blob; the
profile is the part an editor can reason about — is a tight end worth more than
a receiver here, and how much is a quarterback worth.

Positional reception bonuses are reported as a **delta over the base rate** as
well as an effective per-catch value. The delta is the part that changes what a
position is worth: `bonus_rec_te: 0.5` on top of full PPR makes a tight end
catch worth 1.5, and 1.5-against-1.0 is the fact that moves a ranking. The same
treatment applies to `bonus_rec_rb` and `bonus_rec_wr`, so the next scoring
wrinkle does not need the same fix again.

`nonDefault` exists because Sleeper sends every league's complete settings blob
with no indication of which values the commissioner changed. The profile diffs
it against `SLEEPER_DEFAULT_SCORING`, a transcription of Sleeper's standard
template, and lists what differs — including settings turned *off*, because a
league with no interception penalty is unusual and would otherwise read as
ordinary. Keys the table has never heard of (return yardage, first-down
bonuses, tackle-based IDP) are listed too, unless they are zero, which is how
Sleeper spells "switched off".

That table is a transcription, so it can be wrong. It is arranged to fail in
the safe direction: a wrong entry makes an ordinary setting appear in
`nonDefault`, which is visible and correctable. Treating anything unrecognised
as ordinary would hide exactly the settings the diff exists to find.

### Transactions

`normalizeTransactions` (`src/sleeper/normalize.mjs`) gives every completed
move two views. `moves` holds the readable lines every edition has always
passed along as colour, and `buildContext` still sends only those. `sides`
holds one entry per roster, keyed by `rosterId`: what it received and what it
gave up, as player and pick references. `team` is a display name only, for the
reason given under "Team renames". A dropped player nobody added was released
(`to: null`), and an added player nobody dropped came off the wire
(`from: null`). `completedAt` is when the move cleared, which decides whose
week a Monday-night trade's points belong to.

Spent picks never reach either view (`isFuturePick`), and a transaction left
with nothing to report is dropped. In a startup year that removes most
"trades": pick swaps made during the startup draft, using picks the draft then
consumed.

`src/analysis/transactions.mjs#enrichTransactions` adds what a grade needs.
`readTransactions` in `src/pipeline.mjs` assembles it from raw bundles already
on disk and fetches nothing.

- **Roster shape, as of the move.** Sleeper keeps no roster history, so the
  roster comes from that week's WeekData roster (`normalizeWeek`), not
  from today's roster, which already carries later moves. The "before" picture
  removes what the side received and restores what it gave up, so it comes out
  the same whether the entry was saved before the move cleared or after. Each
  shape counts rostered players against the dedicated starting slots for each
  position. It also solves the best lineup, which yields `startsAfter` /
  `startedBefore`: the difference between filling a hole and adding depth. The
  trade report ranks on `starterValue.mjs`'s blend (config `trade`) of each
  player's points per game *played* before the trade's week and Sleeper's
  projection for that week (`pipeline.mjs#readStarterValues`, every rostered
  player on either side); a bye or no projection leaves the per-game average,
  marked on the starter line, and a provider without projections falls back to
  it with `valueBasis` saying so. A moved player who is a contingent backup
  (below) is ranked on his projection alone, none counting as 0, never on his
  fill-in games. The literal Sleeper lineup is never read. The
  other transaction editions, and a provider without player stats, rank on
  points per rostered game from the weeks before the move. A week that is not on
  disk produces `roster: null` with a note, never a guess.
- **Role ahead (trade report).** `src/analysis/projectedRole.mjs`, read by
  `pipeline.mjs#readProjectedRoles` for each moved player: Sleeper's weekly
  projections from the trade's week to the end of the regular season, averaged
  per projected game and split where the level changes by more than
  `trade.projection_split_share` (a level holds for two projected weeks or
  more, so one matchup is not a role change). A week he is not projected to
  play is listed, never averaged in as a 0; his bye is left out. Alongside it,
  the weeks he started this season, and whether every one came while a player
  listed above him on today's depth chart (same team and chart position) did
  not play: if so he is a contingent backup, his average from those games is a
  fill-in figure, and his availability does not count those starts as making
  him a regular starter. The prompt treats a projection as an expectation and
  forbids inventing why one changes. A provider without projections (ESPN)
  contacts nothing and gets the `projections` entry.
- **Claim cost.** A waiver side gets `faab`: the bid, plus its share of the
  league budget and of what the claimant had left. The amount left is
  replayed from every earlier transaction this season: bids spend it, and
  FAAB sent in a trade moves it between rosters. It is not taken from today's
  `waiverBudgetUsed`, which includes later claims.
- **Player history.** Each moved player's points, week by week, with the
  roster that banked them.
- **Scoring.** The part of the scoring profile that applies to the positions
  that moved, so a tight end in a TE-premium league carries the premium.

### Rookie draft order

`src/analysis/draftOrder.mjs#projectDraftOrder` projects next season's rookie
draft from this season's standings. It applies the rule declared in
`config/rookie-draft.yml` (`requireDraftOrderRule`, `draftOrderGroupSizes`)
to the projected playoff field (`projectPlayoffField`). It returns numbers
only.

- **Ownership.** `futurePickOwnership` (`src/league/draftCapital.mjs`) starts
  every team with its own pick in every round and applies the normalized
  traded picks (`openLeague`'s `draftCapital.tradedPicks`, which Sleeper's normalizer
  builds from its `traded_picks`) on top. `normalizeFutureDraftCapital` is built on the same
  walk. Each slot carries `originalTeam` (whose finish decides the slot) and
  `owner` (who holds the pick). Anything reporting a pick names the owner.
- **Slots.** Each slot reports its group, its max points-for, and the gap to
  the slots either side in the group's sort value. A gap is null across a
  group boundary, because the sort value does not separate two groups. It
  also reports its distance from the top-3 line, the race a tank watch
  covers. `pick` labels round 1 only ("1.07"). Later rounds list their owners
  without a pick number, because whether the draft snakes is not declared.
- **The cliff.** For each team on the playoff bubble, `cliff` gives the slot
  its pick would land in if it swapped sides of the line with the team
  across from it. The bubble is the last team in, the first team out, and
  anyone tied with them. The cliff names the pick's owner.

`captureWeek` writes the projection into the week's snapshot as `draftOrder`.
It is absent when the format has no future picks, when no projectable rule
is declared, when the league does not report its playoff field, or when the
rule splits teams on playoffs the league does not play (`noPlayoffs`). An
undeclared rule never fails an unrelated edition. `draftOrderMovement`
compares the projection with an earlier week's saved one, so movement is read
from history rather than recomputed from today's standings. The saved
projection is only as old as the run that captured it. Re-capturing a past
week rewrites its snapshot from the standings at that moment, the same as the
snapshot's `teams`.

### Tank watch

`src/tankWatch.mjs` holds the `tank-watch` edition's gates and facts.
`refuseTankWatch` refuses a league that is not dynasty, a missing rule
(through `requireDraftOrderRule`), and a week before the start week unless
`--early` is passed. The start week is `tank_watch.start_week` in
`config/rookie-draft.yml`, or the regular season's midpoint
(`resolveTankWatchStartWeek`). A league with no playoffs has no midpoint, so it
needs the start week declared. `prepareEdition` (`src/edition.mjs`) runs the gate twice: before the provider is
contacted, with the declared format, and again with the resolved format and
week. `buildPrompt` refuses as well, as a second line of defence.

`tankWatchView` turns the projection into the context block:

- `race`: the first group's picks, with their gaps.
- `stakes`: every pick held by someone other than its original team, in every
  round.
- `cliff`: the bubble picks that would move if their team crossed the line.
- `order`: the whole of round 1.
- `movement`: change since the previous tank watch.

The prize is the top `topLine` entries of the prospect board, run through
`prospectBoardView`. With no board, `prospectBoardUnavailable` says nothing
about the class may be said.

Movement is measured against `data/tank-watch/<season>/week-<n>.json`, which is
written when the prompt is built. That makes it the projection the last tank
watch actually reported, not a later re-capture of that week's snapshot.

### Traded picks in the trade report

FantasyCalc prices every pick of a round the same way: one generic value and
one Early/Mid/Late value each. What separates two 1sts is where they land
under the league's own order. `src/tradePicks.mjs#pickProjection` reads that
from the week's `draftOrder` and adds it to each traded pick as `projection`.
The market values stay beside it as context.

- **Round 1.** `projectedPick` (for example "1.07") out of `of` picks, and
  which side of the playoff line the original team sits on. A bubble team's
  pick also gets `ifOriginalTeamCrosses`, its slot from `cliff`. With a
  declared board it gets `boardAroundPick` (and `boardAroundPickIfCrossed`):
  the board entries ranked within `BOARD_WINDOW` of the slot.
- **Later rounds.** `projectedPick` is null, as in the tank watch.
  `originalTeamRound1Pick` says where the original team picks in round 1.
- **Other drafts.** A pick for a later draft than the one this season's
  standings decide gets no `projection`.

`context.draftProjection` labels the projection with its rule in words, its
status, and the week its standings came from. `context.prospectBoard` carries
only the entries some traded pick is around, each with its source.
`tradePicksUnavailable` writes the matching `unavailable` entries:

- `projectedDraftSlot`: for picks with no projection. That covers every pick
  when no rule is declared.
- `finalDraftOrder`: every slot is still projected.
- `projectedSlotAtTradeTime`: the projection uses today's standings, not
  those on the trade date.
- `laterRoundPickNumbers`: only round 1 has pick numbers.
- The prospect board entry (`prospectBoard` or `prospectsNotOnBoard`).
- `boardRankIsNotAvailability`: the board ranks the class. It is not a mock
  draft.

All but `projectedSlotAtTradeTime` come from `projectedPicksUnavailable`,
which the future stock edition shares.

### Future stock

`src/futureStock.mjs` holds the `future-stock` edition's gate and facts.
`refuseFutureStock` refuses any format but dynasty and says why. `buildPrompt`
refuses as well, and also refuses when the context has no roster window or
pick capital.

`futureStockView` adds two blocks to each team's roster view. `window` comes
from `readRosterWindow`: per-position ages, the starting lineup's age, and
starter points split by age band, all as lines. `draftCapital` comes from
`readPickCapital`: picks held per season and over the horizon, with values
when a market exists. Each held pick of the projected draft goes through
`pickProjection`, the same as a traded pick in the trade report, so it carries
`projectedPick`, `ifOriginalTeamCrosses` and `boardAroundPick`. Picks for
later drafts get no tier and no slot. `context.prospectBoard` carries only the
entries some held 1st is around (`tradeProspectBoard`).

The edition gets no standings table and no transaction colour. Its `teams`
already carries every record, and its subject is who holds which pick. Its
order is not filed, so it has no movement.

### Five-year plan

`src/fiveYearPlan.mjs` holds the `five-year-plan` edition's gate and view;
`src/analysis/fiveYearPlan.mjs` builds the facts. `--team` is an entry in
`OPTIONS` (`src/options.mjs`) that applies to this edition only.
`prepareEdition` refuses a declared non-dynasty format and a missing `--team`
before the league is opened, and an ESPN league through the capability gate
(`futurePicks`, so before ESPN is contacted). After the league opens it
refuses a resolved non-dynasty format and a `--team` that is unknown or
ambiguous, before any week is captured. It then reads the market, the pick
capital, the settled weeks and the strength rating, and the output file name
carries `-team<rosterId>`.

`buildContext` puts the plan in `context.fiveYearPlan` (and `draftProjection`
when the projected draft falls inside the five seasons). The edition has no
`teams`, standings or strength block of its own: the team's strength, standing
and market value ride inside the plan. Its field for the seasons is
`futureSeasons`, not `projections`, because `projections` already means a
trade-report entry in the ESPN matrix. Every absence stays an `unavailable`
entry with its reason: a season's picks (draft held, or issuance not known), the
strength rating, `otherRosters`, `starterProduction`, `pickValues`.

Ages are today's age plus one per season. Stages come from `age_curves`
(`rising` below `peak`, `peak` from `peak`, `declining` from `decline`, `cliff`
from `cliff`), merged per position over the shipped defaults and validated in
`src/settings.mjs`. "Today's starter points" are the points today's starters
scored as starters in the settled weeks; a player with no known age or no
curve is counted in `pointsWithoutStage` rather than in the share. The
edition files no block, so it has no movement. Its saved reply is one a week,
whichever team it is for: the file name older packages accept has no room for
a team.

### Rivalries in the editions

`prepareEdition` resolves the declared rivalries once the league's teams are
known (`resolveRivalries`). For an edition in `RIVALRY_TASKS` (preview, recap,
trade report) it reads every saved season once (`readSavedSeasons`) and gives
each rivalry its `headToHead` record and the week it reads `through`. A
preview reads up to the week before its own, since its game has not been
played. A recap and a trade report read through their own week, so a recap's
record counts the game it is about once that week is settled;
`throughWeekCounted` says whether it is, and the recap prompt calls an
unsettled week's record the one coming into the game. These `rivalryRecords`
go to `buildContext`.

`buildContext` attaches `rivalryView` where both teams of a rivalry appear:
`rivalry` on an `upcomingMatchups` entry or a `thisWeek.games` entry, and
`rivalries` (a list, since a trade of three teams can hold two pairs) on a
trade. The view names teams as they go by now, carries the operator's `name`
and `note` only when written, and gives the record by team name, with
`covered`, `notCovered` and `through`. A pair with no saved meeting carries
`unavailable: "no meeting saved"` instead of a record. A format with no
matchups gets no rivalry blocks, whatever is passed in.

How hot a rivals' matchup is written is editorial: the preview and recap
prompts take it one step above `roast_intensity`, for that post only, and
`config/editorial.yml` says so. The code does not compute an intensity.

### Image cards

A short edition's reply can be drawn as images as well as posted as text. Core
returns the data for each image and draws nothing; that is the website's job.
The contract, with a sample of each card, is
[`docs/plans/image-cards.md`](plans/image-cards.md).

```
prepareEdition → { prompt, context, cardFacts }
                     ↓ the prompt is pasted, and the reply comes back
replyCards(reply, { task, context, cardFacts }) → { status, label, cards, notes }
```

- **The words come from the reply and the numbers from the league.**
  `cardFacts` (`src/cardFacts.mjs`) holds what the prompt does not: roster ids,
  points per game, last published ranks, structured trade items. The reply's
  JSON block gives new ranks and predictions. A trade's letter grade is the only
  value read from the prose, so a wrong score in a post never becomes a score on
  a card. The card's text is still the writer's own.
- **A preview or recap has to match the week first.** Its cover and awards cards
  are made only when at least one post was matched to one of the week's games.
  Otherwise last week's reply, pasted by mistake, would put its headline over
  this week's scores. `cardFacts` saved before 0.7.0 gives neither card.
- **`cardFacts` never enters the prompt.** It is plain JSON, so a caller can
  save it with `context` until the reply is pasted. It is null for an edition
  with no cards. A full or iMessage edition has it, but its reply is
  `unsupported`.
- **An award's roster ids are kept beside it, not in it.** The award facts go
  into the prompt as they are, so a week's analysis holds the ids apart, in
  `awardRosterIds` (`computeAwardFacts` in `src/analysis/week.mjs`), and only
  `cardFacts` reads them. Two teams that share a name each keep their own
  award.
- **Nothing is guessed or cut.** An unknown fact is null. A part that is
  missing, over its limit or not matched to a team comes back as a note, and
  text over a limit is returned whole.
- **A reply is a stranger's text.** `replyCards` reads it in linear time, never
  uses a name from it as an object key, and never quotes it in a note.

Both are pure and browser-safe. The CLI builds short editions but makes no
cards.

### The rooting report

The one thing here that is not an edition and not about one league. It takes a
person's Sleeper leagues and says which players to root for, against, or feel
neutral about this week. It is not part of the pipeline above: no league folder,
no store, no snapshot, and nothing is recorded.

- **Where it sits.** `src/rooting.mjs` is the arithmetic and knows no platform:
  it takes leagues already read (`{ leagueId, weight, starters: { mine,
  opponent } }` or a left-out code) and returns the report. Sleeper's half,
  `src/sleeper/rooting.mjs`, fetches and normalizes, and `src/providers.mjs`
  is the only door to it, as for every provider. Sleeper's field names stop in
  that half.
- **Shared.** `src/core/index.mjs` exports `weightsFromOrder`,
  `buildRootingReport` and the three reads, so the CLI (`rooting` in
  `src/cli.mjs`, with its words in `src/rootingCommand.mjs`) and the website
  give the same answer from the same code. The reads take a `client`, so the
  website supplies its own pacing; the CLI uses `createAccountClient`.
- **It never builds a prompt.** It calls no AI provider, imports nothing from
  `src/generate.mjs` or `src/promptContext.mjs`, and has no prompt file. Each
  score is a sum of league weights (weight where the person starts the player,
  minus weight where the opponent does), so the same facts always give the same
  report; `builtAt` is passed in, never read from a clock.
- **Best ball counts whole rosters.** Nobody sets a lineup there, so each side is
  every active player who can fill a starting slot (`canFill`), at the league's
  full weight. The league and its entries carry `bestBall: true`, because
  whether a player's points count is not known in advance; other leagues have
  no such key. The terminal and the page mark the league, never say anyone
  starts in it, and print `ROOTING_BEST_BALL_NOTE` once. At equal scores,
  players who start in an ordinary league come first. Why:
  [`docs/best-ball.md`](best-ball.md#the-rooting-report).
- **Nothing is dropped silently.** A league is counted or listed as left out
  with a reason from `LEFT_OUT_REASONS`; an unreadable league leaves out only
  itself.
- **One grouping, every surface.** `rootingView` (`src/rootingView.mjs`) letters
  the leagues, puts the players on both sides first and groups the rest. The
  terminal report (`describeRootingReport`), the page `rooting --html` saves
  (`renderRootingHtml`) and the website all start from it, so they show the
  same players with the same verdicts. The page is written only where the
  person asks (`--out`, else `rooting-week-<n>.html` in the current folder) and
  is never opened for them; the build time is shown in the reader's own time
  zone (`rootingBuiltAtText`).

Sleeper only. ESPN is refused in the coverage matrix (`docs/espn-data.md`).
The Sleeper endpoints and the matchup shapes it reads are in
[`docs/sleeper-data.md`](sleeper-data.md#the-rooting-report-reads-a-person-not-a-league).

## State

**League constitution** — mostly static: size, scoring, roster positions,
Superflex status, TE premium, playoff and taxi settings, trade deadline.

**Team state** — roster, starters, bench, taxi, reserve, record, current
ranking.

**Historical ledger**, per week — matchup, score, opponent, potential points,
lineup efficiency, ranking, movement, transactions, awards, the preview
prediction and whether it was right.

**Editorial memory** — recurring jokes, manager tendencies, rivalries, past
trades, previous rankings, bad predictions.

The governing philosophy:

> The publication should remember its own mistakes.

Which is why predictions are persisted at publication time, not reconstructed
afterwards.

## Historical integrity

Historical analysis uses historical snapshots. A preseason ranking generated
after week 1 must use the preseason roster snapshot, and must not incorporate
week 1 results, later transactions, later injuries or later roster changes.

This is why a week's snapshot, once settled, is never rewritten.

A week is captured more than once in the ordinary course of things: its own
preview captures it before kickoff, a run during the games captures it half
played, and only a capture after the provider has scored it (for Sleeper,
`last_scored_leg`, as `league.lastScoredWeek`, when the provider's
`lastScoredWeek` capability is set) holds the final result. That capture writes
`settled: true`, and from then on `captureWeek` reads the week back from disk
instead of fetching it (`isSettledSnapshot` in `src/pipeline.mjs`). Earlier
captures are `settled: false` and are replaced.

A `preview` built from a half-played capture says so. When the current week has
points (`captured.played`), `prepareEdition` passes `weekUnderway` with the time
the scores were read (from the saved raw bundle), and `buildContext` gives each
team's points so far and no result. A past week's preview is written as of
before its games and gets no points of its week. `survival-preview` is
unchanged: its week never sets the chop line.

Without this, a preview for week 5, which reads week 4's results, captured
week 4 again and stamped that day's injury statuses, projected draft order and
team names onto it. A renamed team's old name is what `src/teamIdentity.mjs`
reads out of these snapshots, so a rename between the two captures would have
erased it. The same applied to any edition run with an old `--week`.

Snapshots written before the flag count as settled when they have scores for a
week Sleeper has since scored. The rule errs toward keeping history. Three
things are still changed in a settled week as it is read, and none is written
back:

- a projected draft order the snapshot never recorded is computed, which is
  what every edition did before;
- a bench pain award saved before the award checked positions
  (`withLegalBenchPain` in `src/analysis/week.mjs`) is worked out again from
  the starters and top 5 bench players the snapshot holds;
- a best ball week saved with lineup efficiency, potential points or the awards
  built on them is read without them (`withoutLineupJudgements`).

A recap also works out `awardRosterIds` for a week saved before they were
(`withAwardRosterIds`), from the names in that week's own analysis. A name two
teams shared gives null.

### Best ball weeks

In a best ball league (`league.bestBall`, [`best-ball.md`](best-ball.md))
nobody sets a lineup, so `analyzeWeek` judges none: no side has
`potentialPoints`, `lineupEfficiency` or `optimalLineup`, and `benchPain`,
`managerOfTheWeek` and `lineupMalpractice` are absent, not null.
`benchHighlights` stays, as points that did not count.

- **A settled week** has Sleeper's starters and points, which are the best
  lineup.
- **Any other week** has each team's best lineup so far, worked out from every
  player's points, less anyone in a reserve or taxi slot. Sleeper's own starters
  and total are a placeholder until the week settles and are never read. The
  analysis is marked `notFinal: true`.
- **A lineup that cannot be worked out** (a player with no position on file)
  gives that team `points: null`, no starters, and `pointsUnavailable` with the
  reason. Its game has no result or margin, and the week has no awards and no
  ranks in `scoringOrder`, since any of them could turn on the missing score.
  The elimination ledger leaves the team out of the week and warns.

Each snapshot saves the setting it was read under as `league.bestBall`, because
a league can switch in mid-season and Sleeper reports only today's. A saved week
is read by its own flag, and one without it by the league's current setting
(`wasBestBall`). Season potential points counted from saved weeks
(`recordsThrough`) add a best ball week's points.

A preview lists who is likely to count instead of a lineup
([`prompt-design.md`](prompt-design.md#context-conditional-sections)). Its
averages need every earlier week, so it saves the missing ones first, as a recap
does.

**Reports that look past one week** never read `team.starterIds`, today's
placeholder. `src/analysis/bestBallStarters.mjs` gives them each team's best legal
lineup by points scored in the settled weeks they already read, less anyone in a
reserve or taxi slot:

- `readRosterWindow` (future stock) reads settled weeks only, and names the
  starters in `rosterWindow.startersBasis`.
- `buildFiveYearPlan` does the same in `fiveYearPlan.startersBasis`.
- `readByeExposure` and `captureWeek` use the settled weeks before the first week
  reported. Each entry has `scoredWeeks`, and `context.bestBall.byeExposure` says
  what they are. A `survival-preview` saves missing earlier weeks first. A
  snapshot whose entries lack `scoredWeeks` counted the placeholder's byes, so it
  is worked out again when read, and the file is left as it was.
- With no scored week the starters are not known. The field is then
  `unavailable`, `startersUnavailable` or null, never 0. The five-year plan lists
  one `roster` instead of `starters` and `bench`.

**Trade fit** has no depth moves there. `lineupEffect` keeps the projected lineup
before and after, and lists the other players received as `depthThatCanScore`.
`playerHistory` says a player counted or did not, not started or benched. Trade
cards are unchanged.

### Moves switched off

`league.tradesOff` and `league.pickupsOff` hold in any league, not only best ball.
Each puts a note of the same name in the context, and a section of `system.md`
that hangs on it tells every edition not to suggest such a move. A move already
made is still reported. A trade or waiver report with nothing in it says the
moves are off. With pickups off, elimination editions carry no `faabMarket`, and
its `unavailable` entry says why.

### Raw bundles carry their provider

Each raw bundle under `data/raw/` records the provider it was saved from (a
`provider` field, written by `src/pipeline.mjs` when it saves a fetched week).
A bundle with no `provider` was saved before bundles were tagged, when every
league was Sleeper, so it is read as Sleeper (`DEFAULT_PROVIDER`) and an
existing league folder needs no migration. A bundle tagged with a different
provider than the league's is refused, naming both and the file, because
reading one platform's week as another's would invent a season. A league
folder holds one league.

### Team renames

Sleeper managers rename their teams whenever they like, often mid-season.
Published history is written in the names that were printed, because that is
what the league read, so the same roster can appear under different names in
different weeks. Matching on names alone turned a renamed team into one ranked
first out of nowhere while another vanished.

The roster id is the only identity that survives a rename, so anything that
compares history matches on it (`src/teamIdentity.mjs`):

- **Recording** pins every name in a ranking or prediction block to its roster
  before filing, keeps the published name beside it, and refuses a name that
  matches no team rather than filing a typo as a new team.
- **Reading older files** that carry only names resolves each name as it was
  meant *that week*, from that week's snapshot, then from current names, then
  from the manager's username, which is what Sleeper shows until a team is
  named. A name two rosters have both held is never guessed.
- **The prompt** lists last week's ranking under current names, with
  `formerly` holding the published name, so the model reads a rename as a
  rename.
- **Grading** compares rosters, so a rename between a called shot and its
  result cannot strand the prediction or mark a correct chop call wrong.

No published file is rewritten to achieve this; the resolution happens on read.

## Separating analysis from prose

The long-term goal is that analysis produces an explainable result:

```json
{
  "team": "Bye Week Blues",
  "previous_rank": 12,
  "current_rank": 9,
  "movement": 3,
  "week_score": 158.31,
  "week_rank": 1,
  "reason_codes": ["league_high_score", "qb_breakout", "strong_skill_positions"]
}
```

and the model converts that into prose. Reason codes are not yet implemented;
today the model is given the facts and forms the judgement itself. Moving
further in this direction makes rankings more testable and more explainable.

## Adding another platform

A platform is a directory next to `src/sleeper/` (ESPN's is `src/espn/`, the second platform)
holding a client, a normalizer and a `provider.mjs`. The provider is an object
with the shape of `sleeperProvider` in `src/sleeper/provider.mjs`:

- `name`, `displayName`, `experimental`, `capabilities`, `playerIdSpace`, and
  `keepsLeagueId` (whether a league has one ID for every season);
- `lookupNextSeason(...)`, what `src/nextSeason.mjs` has to know about two
  seasons of a league;
- `fromConfig(config)`, an instance for the league in the config, which refuses
  a missing league ID by naming the fix; `forClient(client, ...)`, an instance
  around an existing client; and `lookupLeague({ id })` for setup;
- on an instance, `openLeague()` returning `{ league, teams, players,
  draftCapital }`, `fetchWeek(week)` returning a raw bundle, and
  `currentWeek()`;
- `normalizeWeek(rawBundle, context)` returning WeekData. It is pure, so saved
  history can be read with no client.

Register it in `src/providers.mjs`; nothing else outside its directory names
it. `LEAGUE_PROVIDER` selects it, and absent means `sleeper`.

Nothing downstream of a provider directory should need to change. If it does,
a platform detail has leaked and belongs back in the normalizer.

**The guard.** `tests/provider-boundary.test.mjs` reads the source (`src/`,
`setup.mjs` and `scripts/`) and fails, naming the file, when:

1. a file outside `src/sleeper/`, `src/espn/` and `src/providers.mjs` imports
   from a provider directory;
2. a raw Sleeper field name (`roster_id`, `owner_id`, `matchup_id`,
   `players_points`, `starters_points`, `fpts_decimal`, `waiver_bid`,
   `last_scored_leg`) appears in code outside `src/sleeper/`. Comments that
   explain Sleeper are allowed;
3. a raw ESPN field name (`RAW_ESPN_FIELDS`: `rosterForCurrentScoringPeriod`,
   `playerPoolEntry`, `lineupSlotId`, …) appears in code outside `src/espn/`.

The Sleeper data itself is described in `docs/sleeper-data.md`.

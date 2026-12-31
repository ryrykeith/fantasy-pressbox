# Fantasy Pressbox

**AI-powered fantasy football league coverage from Sleeper (and,
experimentally, ESPN) data: power rankings, previews, recaps, awards, and
trash talk.**

**Website:** [fantasypressbox.dev](https://fantasypressbox.dev)

Fantasy Pressbox reads your Sleeper league, works out what actually happened,
and writes the weekly content you post in your league chat — in a consistent
voice, with real numbers, week after week.

It is not a chatbot that guesses. Every score, roster and record it prints
comes from your league's real data.

---

## Contents

- [What you get](#what-you-get)
- [How it works](#how-it-works)
- [Results vary between runs](#the-same-prompt-will-not-give-the-same-answer-twice)
- [Requirements](#requirements)
- [Install](#install-step-by-step)
- [Set up your league](#set-up-your-league)
- [ESPN leagues (experimental)](#espn-leagues-experimental)
- [What your league format changes](#what-your-league-format-changes)
- [Your first edition](#your-first-edition)
- [Your weekly routine](#your-weekly-routine)
- [Commands](#commands)
- [The rooting report](#the-rooting-report)
- [Two ways to write the posts](#two-ways-to-write-the-posts)
- [Configuration](#configuration)
  - [Changing the rank emoji](#-changing-the-rank-emoji)
- [Where files go](#where-files-go)
- [Troubleshooting](#troubleshooting)
- [What it costs](#what-it-costs)
- [For developers](#for-developers)

---

## What you get

Every edition is built from your league's real data:

| Edition | What it is |
|---|---|
| **Preseason power rankings** | A ranking of every team before a snap is played. Deliberately blind to results, so it can be held against you later. |
| **Weekly previews** | One post per matchup, with a called shot on the winner and the score. |
| **Weekly recaps** | The autopsy: who won, who left points on the bench, who got exposed. Plus awards. |
| **Weekly power rankings** | A fresh 1-to-N with movement arrows against last week. |
| **Trade report** | A grade for every trade completed in the week, with the trade market's values, each moved player's availability this season and last (games played and started, missed weeks, snap share; Sleeper leagues), his projected role for the rest of the regular season and whether his starts were fill-ins (Sleeper leagues), and, in dynasty leagues, each moved player's stage on his position's age curve (with a one-line summary per side) and where each traded pick is projected to land. Every side shows the change in its projected weekly starting lineup. Where the rookie draft order is declared, each side also shows its own next 1st's projected slot and who holds it, and whether the lineup change moves that slot. A team below the playoff line that sheds lineup points for picks is flagged as a possible tank, as a read with its evidence. |
| **Survival preview, chop recap, survival rankings** | The guillotine league versions of the three weekly editions: who is near the chop line, who got chopped, who is safest. |
| **Tank watch** | Dynasty leagues, second half of the season: the race for next year's top rookie picks and who owns them. |
| **Future stock** | Dynasty leagues: every team ranked on the next three seasons rather than this week. |
| **Five-year plan** | Dynasty leagues: one team you choose with `--team`, and its next five seasons built from facts (ages, each position's age curve, the picks it holds), never a prediction. |

Here is the kind of thing it produces, for an example league with invented
teams:

```
WEEK 1 RECAP • 5/8

😤 PUNT INTENDED 108.46
🔥 LOWERED EXPECTATIONS 82.14

Sometimes you win because you were excellent.

Sometimes your opponent scores 82.14.

Lowered Expectations managed the lowest score of Week 1 and set only 73% of its
optimal lineup.

VERDICT: Punt Intended escaped with the win. Lowered Expectations
finally delivered on the name.
```

It also keeps receipts. Because it records what it predicted, next week's
recap can open by admitting it went 2-4.

---

## How it works

```mermaid
flowchart TD
    A["Your Sleeper league<br/>(public data, no password)"] --> B["Fetch and normalize<br/>(player IDs become names)"]
    B --> C["Snapshot to disk<br/>(this week is written down<br/>before the next one happens)"]
    C --> D["Analyze<br/>(scores, potential points,<br/>lineup efficiency, awards)"]
    D --> E["Build a prompt<br/>(the verified facts,<br/>plus the house style)"]
    E --> F{"Do you have<br/>an API key?"}
    F -->|"No"| G["A file you paste<br/>into ChatGPT or Claude"]
    F -->|"Yes"| H["The posts, written for you"]
    G --> I["Check the length<br/>(Sleeper rejects long messages)"]
    H --> I
    I --> J["Your league chat"]
```
In words, if that diagram does not render: your league data is fetched and
translated into names and numbers, saved to disk so this week can never be
rewritten later, analyzed into facts and awards, then combined with the house
style into a prompt. You either paste that prompt into a chat or let the tool
call an API. Either way the finished posts are length-checked before they
reach your league.

Two ideas do most of the work:

**The data is the source of truth.** The AI is handed a block of verified
facts and told, in strong terms, that it may not invent a single one. It
decides what is *interesting*; it never decides what is *true*.

**The publication remembers.** Every week is saved before the next one
happens. That is what makes movement arrows, graded predictions and
"we ranked you 12th and you led the league in scoring" possible.

## The same prompt will not give the same answer twice

This is worth understanding before you or anyone in your league is surprised
by it.

Fantasy Pressbox guarantees the **facts**. It does not guarantee the
**opinions**, because the opinions are formed fresh by the AI on every run.

| Always the same | Varies every run |
|---|---|
| Scores, records, rosters | Where a team is ranked |
| Potential points, lineup efficiency | Movement arrows *(they follow from the order)* |
| Award winners and their numbers | Which teams are grouped into which tier |
| Who plays whom | The wording, jokes and verdicts |
| The facts available to be written about | Predicted scores, and which storyline leads |

Movement arrows are worth a word of their own. They are always *arithmetically*
correct — `record` recomputes them from your saved history and would flag a
wrong one — but they are computed from that run's ranking order. A team placed
9th in one run and 7th in another honestly shows ↑3 in the first and ↑5 in the
second.

Here is a real example, with the team names changed. The same Week 1 rankings prompt, run twice in two
fresh ChatGPT sessions, produced:

| Team | First run | Second run |
|---|---|---|
| Bye Week Blues | 9th | 7th |
| Lowered Expectations | 7th | 8th |
| Fantasy Island | 4th | 5th |

Every number in both runs was correct. Both checked out against the league
data completely. They simply weighed a 161-point week from a thin roster
differently, which is a judgement call, and judgement calls are exactly what
a power ranking is.

**What this means in practice:**

- If you regenerate because you didn't like a joke, expect the rankings to
  shift too. It is not a bug and it is not the tool changing its mind about
  the facts.
- If you get an edition you like, **keep it**. Do not regenerate hoping for a
  slightly better version of the same thing.
- Once you publish an edition, run `record` on it. That freezes the order, so
  next week measures movement against what your league actually saw rather
  than against a version that only ever existed in a chat window.
- Two people in your league running the same week will get different
  rankings. The commissioner's copy is the one that counts.

To reduce the variation, make `config/rankings.yml` more opinionated — heavier
weights push harder in a consistent direction. You cannot remove it entirely,
and you probably would not want to; an identical ranking every week would be a
spreadsheet, not a publication.

## Requirements

**One thing: Node.js, version 22 or newer.** It comes with `npm`, which is how
Fantasy Pressbox is installed.

There are no other packages to install. No Python, no database, no account to
create, and no Sleeper password — Sleeper's data is public and read-only.

You only need an AI API key if you want the posts written automatically. See
[Two ways to write the posts](#two-ways-to-write-the-posts).

---

## Install, step by step

If you have never done this before, follow all three steps. It takes about ten
minutes, and you only do it once.

```mermaid
flowchart TD
    S(["Start"]) --> A["1. Install Node.js<br/>nodejs.org, the LTS button"]
    A --> B["2. Open a terminal<br/>Mac: Terminal / Windows: PowerShell"]
    B --> C{"Type node --version<br/>Is it v22 or higher?"}
    C -->|"No"| A2["Close the window,<br/>open a new one, try again"]
    A2 --> C
    C -->|"Yes"| D["3. npm install -g fantasy-pressbox"]
    D --> E["Set up your league:<br/>fantasy-pressbox init"]
    E --> F{"Run doctor.<br/>Does it show your league name?"}
    F -->|"No"| G["See Troubleshooting"]
    F -->|"Yes"| H(["Ready for your first edition"])
```
The steps in words: install Node.js, open a terminal and confirm Node works,
install Fantasy Pressbox with npm, then set up your league and check it with
`doctor`.

### Step 1 — Install Node.js

1. Go to **<https://nodejs.org>**
2. Download the button that says **LTS** (it means "the stable one")
3. Open the downloaded file and click through the installer, accepting the
   defaults

### Step 2 — Open a terminal

The terminal is where you type commands. It looks intimidating and is not.

- **On a Mac:** press `Cmd + Space`, type `Terminal`, press Enter.
- **On Windows:** press the Start button, type `PowerShell`, press Enter.

Check that step 1 worked by typing this and pressing Enter:

```bash
node --version
```

You should see something like `v22.14.0`. Any number 22 or higher is fine.

> **If you get "command not found"**, Node did not install correctly, or this
> window was open before you installed it. Close the window, open a new one,
> and try again.

### Step 3 — Install Fantasy Pressbox

```bash
npm install -g fantasy-pressbox
```

The `-g` makes `fantasy-pressbox` a command you can run from any folder. Check
it worked:

```bash
fantasy-pressbox
```

You should see the Fantasy Pressbox scoreboard and the three steps to your
first edition. Run it again from inside a league folder and it lists that
week's commands instead. `fantasy-pressbox --help` shows every command and
option.

> **If you get a permissions error** (`EACCES`) on a Mac or Linux, your Node
> install keeps global packages somewhere your user cannot write. The fix
> most people use is to install Node through a version manager such as
> [nvm](https://github.com/nvm-sh/nvm); don't reach for `sudo`.

Updating later is the same command. Your leagues live in their own folders
(next section), so an update never touches them.

---

## Set up your league

Each league gets a folder of its own, holding its settings, its history and
its output. Make one with `init`:

```bash
fantasy-pressbox init --workspace ~/leagues/my-league
```

Use any folder name you like. `init` creates the folder and asks a handful of
questions in plain language. Press Enter to accept any answer shown in
brackets.

> Without `--workspace`, `init` sets up **the folder you are in**. That is
> fine if you made an empty folder and moved into it first; it is not what you
> want in your home folder.

It asks for:

**1. Your Sleeper league ID.** Open your league at
[sleeper.com](https://sleeper.com) in a web browser and look at the address
bar. You'll see something like:

```
https://sleeper.com/leagues/1234567890123456789/team
                            └──── this bit ────┘
```

You can paste the entire address — setup pulls the ID out of it. It then
checks the ID against Sleeper and shows you the league's name, season and
number of teams, so you know immediately if you grabbed the wrong number.

**2. What the publication should call your league.** Sleeper's name is offered.

**3. What kind of league it is.** Dynasty, redraft or guillotine. Setup offers
what Sleeper reports, including guillotine for a league Sleeper runs itself,
which it calls Chopped. If your commissioner chops teams by hand in an ordinary
Sleeper league, Sleeper does not know, so choose guillotine here. [What your league format changes](#what-your-league-format-changes)
explains what each choice does. Setup also says when Sleeper runs your league as
[best ball](#best-ball-leagues). That is not a choice, so it asks nothing.

**4. Whether the scoring is right.** Setup shows the scoring Sleeper reports:
PPR, any tight end premium, the passing touchdown value and superflex. Every
edition is written from these, so check them. If they are wrong, they need
fixing in Sleeper.

**5. What your format needs.** A dynasty league is asked how its rookie draft
is ordered (choose from the common rules, or write your own later), whether
later rounds are linear or snake, and optionally when the tank watch opens.
These go in `config/rookie-draft.yml` in the league folder. A guillotine league
gets an empty `config/guillotine.yml`. If your commissioner does the chopping,
record each week's elimination in it. If Sleeper does, it can stay empty.

**6. Whether you want the posts written for you.** Choose "paste it myself"
to use Fantasy Pressbox for free. You can change this later.

**7. How it should sound.** Humorous, analytical, or unhinged, and your Sleeper
post length limit (900 characters is a safe default).

Your answers are saved to a file called `.env` in the league folder. That file
stays on your computer. Setup checks the folder loads before it finishes, so
every command works straight away with no editing.

Run `init` again on the same folder any time to change your answers: what you
answered before is offered again, nothing is replaced without asking, and your
previous settings are backed up first. A folder that already holds a different
league is not taken over without asking.

When it finishes, move into the league folder and check everything works:

```bash
cd ~/leagues/my-league
fantasy-pressbox doctor
```

You should see your league name, your team count, and your league format.
Setup's closing screen prints these same commands, then the weekly routine,
written the way you run Fantasy Pressbox: `fantasy-pressbox` after a global
install, `npx fantasy-pressbox` through npx, or `node <path>/src/cli.mjs`
from a clone of the repository.

---

## ESPN leagues (experimental)

Fantasy Pressbox was built for Sleeper. It can also work from an ESPN fantasy
football league. **ESPN support is experimental.** ESPN's API is unofficial and
undocumented, no one has yet checked this support against a live league, and
ESPN can change what it sends at any time. It is built from public
descriptions of that API, and it stops with an error naming the page and field
(`EspnShapeError`) when a response is not what those descriptions say, rather
than guess. `docs/espn-data.md` labels every fact it relies on as verified,
operator-checked or assumed.

### Choosing a provider

The platform is the `LEAGUE_PROVIDER` setting in `.env`: `sleeper` or `espn`.
Left empty it means `sleeper`, so a Sleeper league needs no change. `init`
asks which platform your league is on and writes the setting for you.

### Two routes for ESPN's data

`ESPN_ROUTE` decides how ESPN's data reaches Fantasy Pressbox:

| `ESPN_ROUTE` | What happens | Cookies |
|---|---|---|
| `import` (the default) | You save your league's JSON pages from ESPN in your own browser, then import them. Fantasy Pressbox never contacts ESPN. | None |
| `fetch` (opt-in) | Fantasy Pressbox asks ESPN's servers itself. | A private league needs two, which are passwords |

### Set up on the import route (the default)

1. Run `fantasy-pressbox init --workspace ~/leagues/my-league`, choose ESPN,
   then Import. Paste your league's ID or its web address: the number after
   `leagueId=` in the address (for example `leagueId=1234567`).
2. Run `fantasy-pressbox import-espn --week <n>` with no files. It prints the
   addresses to open: the league page, plus two pages for the week (matchups
   and transactions).
3. Open each address in your browser, signed in to ESPN if your league is
   private, and save the page into your league folder. Never save it into the
   Fantasy Pressbox folder.
4. Run `fantasy-pressbox import-espn --week <n> <the saved files>`.
5. Run `fantasy-pressbox doctor`. It makes no request on this route. It lists
   the addresses, the weeks imported and the period each saved page is from.

Repeat steps 2 to 4 each week. Save the league page again every week along
with that week's two pages: a league page older than the newest week page is
refused, because its standings and rosters would be out of date.

This is your own manual, personal use of your own league's pages. It is not
something ESPN permits: saving a page is still copying under the Disney Terms
of Use (§2.B(ii)). Whether a private league's page shows in a browser on a
plain signed-in visit has not been checked yet.

### The cookie fetch (opt-in)

**Read this before choosing it.**

- **It is automated access to ESPN**, which Disney's Terms of Use bar
  (§2.B(x); [disneytermsofuse.com/english/](https://disneytermsofuse.com/english/),
  last updated May 24, 2024). It is against ESPN's terms.
- **You choose it for your own league, at your own risk.** Nothing here says
  ESPN allows it.
- **The cookies are passwords.** Anyone holding them can act as you on
  ESPN.

If you still want it, set `ESPN_ROUTE=fetch` (or choose Fetch in `init`).
A public league needs no cookies. A private league needs two, copied while you
are signed in to ESPN:

1. Open fantasy.espn.com and sign in.
2. Open your browser's developer tools (usually F12), then the Application tab
   (Storage in Firefox), then Cookies, then `https://fantasy.espn.com`.
3. Copy the value of the cookie called `espn_s2`, and of the cookie called
   `SWID` (it looks like `{XXXXXXXX-XXXX-...}`, braces included).
4. Put them in the league folder's `.env` as `ESPN_S2` and `ESPN_SWID`.
   `init` does this for you and hides what you type.

Both are needed, or neither. They live only in the league folder's `.env`:
never paste them into a chat, an issue, a post or a file you share, and keep
the file out of git. Fantasy Pressbox sends them only to ESPN, and never
prints them, logs them or saves them under `data/`. They are not read at all
when `ESPN_ROUTE` is `import`. If they stop working, copy fresh values:
`doctor` explains the 401 ESPN returns.

### What an ESPN league gets, and what it doesn't

| | On ESPN |
|---|---|
| **Gets** | `preview`, `recap`, `rankings`, `preseason-rankings` and the trade report, plus `record`, `check` and `grade` |
| **Refused** | `tank-watch`, `future-stock` and `five-year-plan`: ESPN's traded picks are not read in this version, so who holds which future pick is not known |
| **Refused** | The guillotine editions (`survival-preview`, `chop-recap`, `survival-rankings`): guillotine is not supported on ESPN in this version |
| **Refused** | A matchup period that spans more than one NFL week |
| **Redraft** | A keeper league is treated as redraft. A declared dynasty is accepted, but the editions that need traded future picks refuse |
| **Names** | Teams are named by their team name. Manager names are not available until ESPN's member display names are confirmed |
| **Season** | The current season only |
| **Best ball** | Not detected: we found no sign that ESPN offers it |

[`docs/espn-data.md`](docs/espn-data.md#coverage-matrix) has the full coverage
matrix: what every edition, command and context fact does on an ESPN league.

Trade values come from FantasyCalc, matched by ESPN player ID, with the credit
described under [Trade values](#trade-values--fetched-for-you). Bye weeks come
from the nflverse schedule, as described under
[Bye weeks](#bye-weeks--shipped-with-the-package).

---

## What your league format changes

Setup asks for the format because it decides which editions make sense and
how teams are judged. It is saved as `LEAGUE_FORMAT` in `.env`.

| | Dynasty | Redraft | Guillotine |
|---|---|---|---|
| **Detected from Sleeper?** | Yes | Yes | **Only if Sleeper runs it (Chopped)** — otherwise declare it |
| **Weekly editions** | `preview`, `recap`, `rankings` | `preview`, `recap`, `rankings` | `survival-preview`, `chop-recap`, `survival-rankings` |
| **Rankings judge** | This season and the long term: starting lineup, dynasty value, depth, quarterback, future picks | This season only: starting lineup, depth, contender status | Not being last: weekly floor, bye-week exposure, remaining FAAB |
| **Extra editions** | `tank-watch`, `future-stock`, `five-year-plan` | — | — |
| **Strength rating** | Yes (lineup, depth, market value, age window, draft capital) | Yes (lineup, depth, market value) | No |
| **League config** | `rookie-draft.yml`, a prospect board | — | `guillotine.yml` |
| **Any format** | `rivalries.yml` (optional) | `rivalries.yml` (optional) | `rivalries.yml` (optional) |

**Does a guillotine league have to be declared?** In a guillotine league the
lowest scorer each week is eliminated. It depends who does the eliminating:

- **Sleeper runs it.** Sleeper calls these leagues Chopped. Fantasy Pressbox
  detects the format and reads each week's chop from Sleeper, so there is
  nothing to declare and nothing to write down. If `LEAGUE_FORMAT` says
  something else, your setting wins and each edition warns that the two differ.
- **Your commissioner runs it**, on an ordinary Sleeper league, by removing the
  chopped team's owner and dropping its players to waivers. Sleeper still
  describes a head-to-head league, with matchups that mean nothing. Set
  `LEAGUE_FORMAT=guillotine`, and write each chop in
  [`config/guillotine.yml`](#configguillotineyml--who-has-been-chopped).

**A Chopped league with eliminations turned off** counts as the second kind.
Sleeper calls it Chopped but removes nobody, so it is read as redraft until you
declare it. `doctor` tells you when your league is like this.

**Sleeper's Playoff Chopped leagues have not been checked.** We don't know
whether they are detected or whether their chops are read correctly.

In a guillotine league, any pairings in Sleeper's data are thrown away rather
than printed. `preview`, `recap` and `rankings` refuse to run and name the
edition that replaces them. `doctor` prints the format the tool is using and
whether it was declared or detected.

`tank-watch`, `future-stock` and `five-year-plan` look at future seasons and
rookie drafts, so they refuse redraft and guillotine leagues.

### Best ball leagues

In a best ball league nobody sets a lineup. After the games, Sleeper counts each
team's highest-scoring legal lineup.

Fantasy Pressbox finds this from Sleeper, so there is nothing to set. It goes with
any format: a best ball league is still dynasty, redraft or guillotine, and gets
that format's editions. `init` and `doctor` both say when your league is one.

| Edition | What changes in a best ball league |
|---|---|
| **Previews** | Name the players likeliest to count, by points per game this season, not a lineup. |
| **Recaps and chop recaps** | Never praise or mock a lineup. There is no Manager of the Week, Lineup Malpractice or Bench Pain award. |
| **Rankings** | Count depth as points, because the best of a deep roster scores each week. |
| **Trade and waiver reports** | Treat a player outside the likely lineup as one who can still score, not as cover. |
| **Tank watch** | Never suggests that a team can lose by benching players. |
| **Future stock, five-year plan, survival editions** | Take each team's starters to be its best lineup by points scored so far. |
| **Rooting report** | Counts whole rosters. See [How the weights work](#how-the-weights-work). |

Best ball leagues on Sleeper start with trades and pickups switched off. In any
league with either one off, no edition suggests that kind of move.

**What is not known:**

- **How soon after the last game Sleeper settles a week.** Until it does, a recap
  uses each team's best lineup so far and says that scores can still change. Build
  it again later for the final version.
- **Whether Sleeper counts players on injured reserve or a taxi squad.** They are
  left out of a best lineup so far, a preview's likely players and the rooting
  report. A settled week uses Sleeper's own scores.

**On ESPN, best ball is not detected.** We found no sign that ESPN offers it.
[`docs/best-ball.md`](docs/best-ball.md) has the evidence behind all of this.

---

## Your first edition

From inside your league folder (or with `--workspace ~/leagues/my-league` added
to each command):

**1. Build the prompt.** Before the season starts, run the preseason rankings;
once games are being played, run the week's rankings (or `survival-rankings`
in a guillotine league):

```bash
fantasy-pressbox rankings
```

It works out which week it is from Sleeper, saves that week's data, and writes
a file into the league folder's `output/` folder. It tells you which one:
`Prompt written to …`.

**2. Get the posts written.** Open [ChatGPT](https://chatgpt.com) or
[Claude](https://claude.ai) and start a **new chat**. Either drag the file in
as an attachment, or open it and copy the whole thing into the message box.
On a Mac, this puts the entire file on your clipboard in one step:

```bash
cat output/2026-week04-rankings-prompt.md | pbcopy
```

The file carries everything needed — your league, the scores, the house style
— so there is nothing to explain and nothing to type alongside it. Send it.

**3. Post it.** The reply is split into separate posts, divided by a line
containing `%%%`. Post each chunk separately in your Sleeper league chat — the
chat there does not render formatting and rejects very long messages, which is
why the content is already broken up for you.

**4. Record it.** Copy the whole reply into a text file in `output/` and file
it:

```bash
fantasy-pressbox record output/my-rankings.txt --task rankings
```

That freezes the order your league actually saw, so next week's rankings show
movement arrows against it. (`--task preseason-rankings` for the preseason
edition.)

That's a full edition. If you set up an API key, add `--generate` to step 1
and it does steps 2 and 4 for you; see
[Two ways to write the posts](#two-ways-to-write-the-posts).

---

## Your weekly routine

```mermaid
flowchart TB
    subgraph T["Thursday, before kickoff"]
        direction TB
        A1["Run: preview"] --> A2["Paste into ChatGPT or Claude"]
        A2 --> A3["Post to Sleeper"]
        A3 --> A4["Run: record, task preview<br/>(so the picks can be graded)"]
    end
    subgraph U["Tuesday, after the games"]
        direction TB
        B1["Run: recap"] --> B2["Paste, then post"]
        B2 --> B2R["Run: record, task recap<br/>(so the recap is kept)"]
        B2R --> B3["Run: rankings"]
        B3 --> B4["Paste, then post"]
        B4 --> B5["Run: record, task rankings<br/>(so next week shows movement)"]
        B5 --> B6["Optional: transactions<br/>(if anyone traded)"]
    end
    T --> U
```
Twice a week, from your league folder. Thursday you build previews and record
the picks; Tuesday you build the recap and the rankings, and record the new
order. In a guillotine league the three editions are `survival-preview`,
`chop-recap` and `survival-rankings`; the routine is the same.

### Don't skip `record`

The `record` steps are the ones people forget, and they are what give the
publication its memory:

- **Without the preview recorded**, there are no picks to grade, so the recap
  cannot say how the predictions did.
- **Without the rankings recorded**, next week measures movement against the
  last ranking that *was* recorded — two or three weeks old — and every arrow
  quietly describes the wrong span. This has happened: one missed week threw
  off a whole season's movement arrows.
- **Without the recap recorded**, what you wrote exists only in the chat. The
  same goes for a trade report, a tank watch and every other edition. These
  replies carry no picks and no order, so `record` saves the text and changes
  nothing else.

One reply is kept for each edition and week, in `data/editions/`, and it goes
into your [league file](#a-league-file). Recording a different one replaces it,
and `record` says so with the date the old one was saved. That includes the
five-year plan: one is kept a week, whichever team it is for. `record` refuses a
recap or report file that is empty, that is the prompt instead of the reply, or
that ends with another edition's picks or rankings.

Each edition prints which ranking it is measuring movement against
(`Measuring movement against "week-3" rankings.`). If that isn't last week,
you missed a `record`, and the edition warns you, naming the weeks with no
ranking. The prompt then tells the AI which edition the arrows measure from,
not to call it last week, and to allow `max_normal_movement` spots for each
week the arrows span. It also gets each skipped week's scores, results and
opponents, with that week's top and bottom scorer, so it can explain a move
that one big week caused; a skipped week with nothing saved is marked
unavailable, never guessed. `doctor` lists every week since the newest recorded
ranking that has none.

Team renames are handled for you. Managers rename teams whenever they like;
`record` pins every name to its Sleeper roster, so a renamed team keeps its
history and its arrow. Each edition lists the renames it noticed. A name in
the reply that matches no team at all is refused rather than filed as a new
team — fix the typo in your file and run `record` again.

### Thursday — before the games

```bash
fantasy-pressbox preview
```

Paste the file into a new chat, post the previews, then copy the reply (with the
chat's copy button, not by highlighting) into a file and record it, so next week can grade the picks:

```bash
fantasy-pressbox record output/my-previews.txt --task preview
```

In playoff weeks a Sleeper league's preview also covers the bracket, read from
Sleeper's winners and losers brackets. Winners-bracket games come first, as
elimination games with each team's seed and its next opponent. Each team on a
bye gets a line saying whom it waits for. Losers-bracket games get their own
section. Sleeper doesn't say whether a team moves on in the losers bracket by
winning or by losing, so the preview never says what those games decide. The
routine is the same: every game in both brackets gets a pick, `record` files
them, and the recap grades them. A playoff format with rounds longer than one
week is not covered yet: the preview previews the games and says it could not
read the bracket.

If your league plays its losers bracket for last place, say so with `LAST_PLACE`
in [`.env`](#configuration). Previews, recaps and image cards then call the
deciding game the last-place game, and the games on the way to it say that the
lower scorer is headed there.

If your two lowest teams' total points over the playoff weeks decide it instead,
`LAST_PLACE=bottom-two-total-points` has every playoff preview and recap follow
the two totals. The preview makes no pick for that battle.

In a **best ball** league nobody sets a lineup, so the preview names the players
likeliest to count: each team's best lineup by points per game this season,
leaving out anyone who is out or on bye. That is what they have averaged, not a
prediction that they will count. If the week has already begun, each team's
points are its best lineup so far, and the preview says they can still change.
In week 1 there are no averages yet, so it names no players. Neither does a
preview built after its week is over, since the lineup would give the result
away.

### Tuesday — after the games

```bash
fantasy-pressbox recap
```

Same routine. This one grades last week's predictions automatically, so the
recap can open by admitting what it got wrong. (`fantasy-pressbox grade`
shows the same grading on its own.) Save the reply, so the recap is kept:

```bash
fantasy-pressbox record output/my-recap.txt --task recap
```

Then the rankings, and record them:

```bash
fantasy-pressbox rankings
fantasy-pressbox record output/my-rankings.txt --task rankings
```

If anyone traded, grade it:

```bash
fantasy-pressbox transactions
fantasy-pressbox record output/my-trades.txt --task trade-report
```

A week with no trades says so and builds no prompt.

### Starting mid-season or missed a week

Starting coverage in week 7, or skipped a week? Save every completed week that
is not on disk yet with one command:

```bash
fantasy-pressbox catch-up
```

It saves weeks 1 through the last completed week in order, skips any week
already settled without fetching it, and prints one line per week. Run it again
and it fetches nothing. `--through 5` stops at week 5. The weeks it saves carry
today's team names and records, because Sleeper keeps no history of them; the
snapshots are flagged `backfilled`. On an ESPN league that imports saved pages,
it fetches nothing: it lists the weeks still missing and the pages to save.

Then it fills in the editions those weeks never had. It lists the completed
weeks with no recorded ranking, no recorded preview and no recap, and asks
which editions to build (rankings, previews, recaps; rankings is the default)
and how many weeks, oldest first:

```text
Missed editions through week 14:
  rankings  weeks 8-14
  recap     weeks 8-14
  preview   weeks 8-14

Which editions? preview, recap, rankings or none, joined by commas [rankings]:
How many weeks, oldest first? A number, a range (8-10) or all [all]:
```

In a script, or to skip the questions, say it with flags: `--editions
rankings,preview,recap` (or `none`) and `--weeks 2` (the oldest two missed
weeks) or `--weeks 8-10`. Given either flag, or run without a terminal, it
asks nothing; the defaults are rankings for every missed week.

Rankings chain: week 9's arrows measure from week 8's recorded ranking. So
without `--generate` only the oldest missing ranking is built. Paste it into
a chat, `record` the reply with `--week 8`, and run `catch-up` again for week
9. With `--generate`, each week is written, recorded and followed by the next,
up to the number of weeks you chose. Previews and recaps don't chain, so every
week you choose is built in one run. Each prompt lands in `output/` under the
usual name (`2026-week08-rankings-prompt.md`).

Every edition built for a past week (by `catch-up` or by `--week`) is written
as of its own week: that week's records, rosters and team names, nothing from
later. It is also labelled as a catch-up. The prompt file opens with one line
for you to post first, above the reply, such as `Week 8 power rankings
(catch-up edition)`, and with `--generate` that line is already at the top of
the finished posts. The model never writes it. `record` accepts a reply with
or without the label line.

If you forget, the editions that look back over the season (`recap`,
`rankings`, the trade and waiver reports, and the rest that are about a
finished week) do it for you: before building, they save every earlier week
with no settled snapshot, in order, and say which (`Saved week 5 first: it was
not on disk.`). The strength rating, rivalry records and player histories then
include the week you skipped. A week already settled is never fetched again.
On an ESPN league that imports saved pages, the edition fetches nothing: it
names the pages still to save and is built without those weeks. A backfilled
week's team names are today's, so they are never used to work out which team
a name meant in that week's published rankings.

### Posting somewhere else

For an iMessage group chat, add `--format imessage` to get one longer
consolidated message instead of Sleeper-sized posts:

```bash
fantasy-pressbox rankings --format imessage
```

### Short posts or longer ones

Power rankings, previews, recaps and trade reports are **short by default**: a
brief paragraph for each team, game or side of a trade, with labelled lines such
as `VERDICT:`. Rankings, previews and recaps open with a `HEADLINE:`, and a
recap's awards post closes with a `VERDICT:`. For the longer posts, add
`--length full`:

```bash
fantasy-pressbox rankings --length full
```

- It applies to that run only, so add it each time. `catch-up` takes it too.
- Short rankings have no tiers post, and short previews have no
  `KEY QUESTION:`. `--length full` brings both back.
- An `--format imessage` edition is always full. Every other edition has one
  length.
- If your league folder has its own copy of an edition's prompt file from before
  short posts existed, that edition still builds full, and the command says so.
  To get short posts, copy the shipped file again and redo your changes.

---

## Commands

Run every command from inside a league folder, or point it at one with
`--workspace <folder>` (or set `PRESSBOX_WORKSPACE=<folder>` once in your
terminal). Only `init`, `import-league`, `check` and `rooting` work without one.

| Command | What it does |
|---|---|
| `fantasy-pressbox init` | Set up a league folder. Run this first. With `--workspace <folder>` it creates that folder. |
| `fantasy-pressbox doctor` | Check your settings, league config and connection, and see where the league stands: the week, what was recorded for last week, every week since the newest recorded ranking that has none, which recaps are saved, whether its predictions can be graded, and what this week still needs. Run this when something is wrong. |
| `fantasy-pressbox fetch` | Just download and save a week of league data. |
| `fantasy-pressbox catch-up` | Save every completed week that is not on disk yet, in order: for a mid-season start or a skipped week. Then build the missed rankings, previews and recaps you choose, oldest first (`--editions`, `--weeks`). `--through <n>` stops at week `n`. See [Starting mid-season or missed a week](#starting-mid-season-or-missed-a-week). |
| `fantasy-pressbox import-espn --week <n> <files>` | ESPN leagues (experimental): import pages you saved from ESPN yourself. Fantasy Pressbox never contacts ESPN on this route. Run it with no files to see the addresses to open in your signed-in browser; save each page into your league folder, never into the Fantasy Pressbox folder. Save the league page each week along with the week's two pages: a league page older than the newest week page is refused, because its standings and rosters would be out of date. This is your own manual, personal use of your league's pages. |
| `fantasy-pressbox preview` | Build this week's matchup previews. |
| `fantasy-pressbox survival-preview` | Build this week's survival preview. Guillotine leagues only — it replaces `preview`. |
| `fantasy-pressbox recap` | Build last week's recap and awards. |
| `fantasy-pressbox chop-recap` | Build last week's chop recap and awards. Guillotine leagues only — it replaces `recap`. |
| `fantasy-pressbox rankings` | Build the power rankings. |
| `fantasy-pressbox survival-rankings` | Build the power rankings for a guillotine league — the teams still alive, ranked on the floor that keeps them there. Guillotine leagues only; it replaces `rankings`. |
| `fantasy-pressbox preseason-rankings` | Build preseason rankings, ignoring all results. |
| `fantasy-pressbox transactions` | Grade the week's trades against the trade market's values. A week with no trades is reported and skipped. |
| `fantasy-pressbox tank-watch` | Build the tank watch: the race for next season's top rookie picks, who owns them, and which picks jump if their team crosses the playoff line. Dynasty leagues only. It needs a declared draft order (see `config/rookie-draft.yml`) and opens from the middle of the regular season. |
| `fantasy-pressbox future-stock` | Rank every team on the next three seasons rather than this week: production by age band, each position's age curve, and priced future picks, with its own weight set (`weights.future_stock` in `config/rankings.yml`). Dynasty leagues only. Its order is not filed, so it prints no movement arrows. |
| `fantasy-pressbox five-year-plan --team <name or roster id>` | Plan one team's next five seasons: each player's age and stage on the position's age curve, how many of today's starters are past their decline age, how much of today's starter production comes from players still before the cliff, the picks held for each draft, and the team's strength rating, standing and market value today. See [The five-year plan](#the-five-year-plan). Dynasty leagues only. |
| `fantasy-pressbox record <file> --task <name>` | Save a finished edition you pasted back from a chat. For `preview`, `survival-preview`, `rankings`, `survival-rankings`, `preseason-rankings` and `postseason` (the final rankings, which no command builds yet) it also files the picks or the order. For `recap`, `chop-recap`, `trade-report`, `tank-watch`, `future-stock` and `five-year-plan` it saves the reply only. Without `--week` it uses the week the edition's own command would. |
| `fantasy-pressbox check <file>` | Check a file of posts against the league's post length limit (`POST_MAX_LENGTH`). It warns when a reply has lost its blank lines, which is what highlighting and copying does; use the chat's copy button. |
| `fantasy-pressbox grade` | Show how last week's predictions actually did. |
| `fantasy-pressbox rooting --username <name>` | Who to root for this week across every Sleeper league you play in. Separate from the league coverage, needs no league folder and calls no AI. See [The rooting report](#the-rooting-report). |
| `fantasy-pressbox migrate <folder>` | Copy this league — `.env`, league settings, `data/` and `output/` — into a new folder. Nothing is removed. See [Moving a league](#moving-a-league). |
| `fantasy-pressbox export-league [file]` | Save this league's history and settings as one league file (by default in `output/`). It never holds your AI key or ESPN cookies. See [A league file](#a-league-file). |
| `fantasy-pressbox import-league <file>` | Turn a league file into a league folder: this folder, or the one `--workspace` names. It refuses a folder that already holds a league. |
| `fantasy-pressbox season-summary` | Print and save a finished season's facts. See [A season in one file](#a-season-in-one-file). |
| `fantasy-pressbox next-season <league id>` | Move this league folder to its next season, once the old one is over. It shows what will change, then asks. See [Starting the next season](#starting-the-next-season). |

Useful options:

| Option | What it does |
|---|---|
| `--week 3` | Work on a specific week instead of the current one. |
| `--format imessage` | One long message instead of Sleeper-sized posts (`sleeper` is the default). |
| `--length full` | The longer posts for rankings, previews, recaps and trade reports (`short` is the default). For that run only; `imessage` is always full. See [Short posts or longer ones](#short-posts-or-longer-ones). |
| `--emoji none` | No rank emoji for this run (`default` puts the shipped table back). Your league's setting is not changed. |
| `--generate` | Call the AI for you and write finished posts. |
| `--task <name>` | Which edition a file is, for `record`: any edition above (`trade-report` for `transactions`). |
| `--early` | Run the tank watch before its start week. |
| `--team 3` | Which team a `five-year-plan` is about: its name (`--team "Punt Intended"`, or a name it used before), its manager's username, or its roster id. A name that has meant more than one team is refused; use the roster id. Only that edition uses it. |
| `--through 5` | The last week `catch-up` saves (default: the last completed week). |
| `--editions rankings,preview` | Which missed editions `catch-up` builds: `rankings`, `preview`, `recap`, or `none` (default: `rankings`). |
| `--weeks 2` | How many missed weeks `catch-up` builds, oldest first, or a range such as `--weeks 8-10` (default: all of them). |
| `--refresh-market` | Fetch trade values again instead of reusing the ones saved for that week. |
| `--refresh-players` | Re-download the NFL player list instead of using the cached copy. |
| `--username <name>` | Whose Sleeper leagues `rooting` reads. |
| `--leagues 111,222` | The leagues `rooting` counts, in order of importance, without asking. `111:3,222:1` gives your own weights; `111@4` names your team (roster id 4) in a league. |
| `--out <file>` | Also save the rooting report to this file (with `--html`, the page). |
| `--html` | Save the rooting report as a web page instead of printing it. |
| `--recreated` | For `next-season`: the new league was made again from scratch rather than renewed, but it is this league. |
| `--yes` | For `next-season`: make the changes without asking. |
| `--season <year>` | For `season-summary`: which finished season, such as `2025`. The default is the season your league is on, once it is over. |
| `--fetch` | For `season-summary --season`: first fetch that earlier season's weeks from Sleeper. |
| `--workspace <folder>` | Use a league folder other than the one you are in. `PRESSBOX_WORKSPACE` does the same. |

---

## The rooting report

If you play in several Sleeper leagues, a player on your team in one league is
often on your opponent's in another. The rooting report answers one question:
**who should I root for this week, and who against?**

It is separate from the league coverage. It is not an edition, it builds no
prompt and it calls no AI, so `--generate`, your API key and your league's
`.env` have nothing to do with it. It needs no league folder: it reads Sleeper
for the username (or league IDs) you give it, writes nothing into the folder
you are in (the NFL player list is cached in your system's cache folder), and
saves the report only if you pass `--html` or `--out`. It is Sleeper only; an ESPN league is
never read or counted.

```bash
fantasy-pressbox rooting --username quillfan          # print it in the terminal
fantasy-pressbox rooting --username quillfan --html   # save it as a web page
```

`--html` saves one page, `rooting-week-<n>.html` in the folder you are in (or
the file `--out` names), and prints its full path; open it in any browser, or
print it. Nothing is opened for you. The page shows your Sleeper username and
your league and team names, so think before sharing it.

In the terminal it looks like this, for the three invented leagues of the
worked example below and one league it could not count:

```text
Rooting report for QuillFan: 2026 week 12

Leagues counted (3), most important first
  A  Quill Cup (weight 3): Quill Drivers vs Ron Rockets
  B  Ink Bowl (weight 2): Quill Drivers vs Ron Rockets
  C  Margin League (weight 1, best ball): Quill Drivers vs Ron Rockets
  Best ball: his points count only if he makes the best lineup.

On both sides (3)
  Avery Quill  QB KC   root for      yours A, B  theirs C
  Bram Ostler  RB DET  root against  yours C     theirs A
  Cato Wren    WR MIA  neutral       yours A     theirs B, C

Root for (1)
  Most (1)
    Avery Quill  QB KC   yours A, B  theirs C

Root against (1)
  Some (1)
    Bram Ostler  RB DET  yours C     theirs A

Neutral (1)
  Cato Wren    WR MIA  yours A     theirs B, C

Leagues left out (1)
  Draft Day Soon: The league has not finished its draft, so nobody has a lineup yet.

Built Nov 22, 2026, 11:05 AM CST.
Lineups can change until kickoff, so run it again before the games.

To build it again without questions:
  fantasy-pressbox rooting --username quillfan --week 12 --leagues 111:3,222:2,333:1
```

Each league gets a letter, A for the one that matters most. `yours A, B` means
he is yours in leagues A and B, `theirs C` that he is your opponent's in C. That
means he starts, or in a best ball league that he is on the roster. Players on
both sides come first. Then the rest are grouped by how much to root: **Most**
when his score is at least your heaviest league's weight, **Some** at half of it
or more, else **A little**. The time is in your own time zone. The page groups
them the same way.

`tests/rooting-readme.test.mjs` checks that this sample is exactly what the
command prints for that input.

### How the weights work

Each league gets a weight, a number of 0 or more. By default the weights come
from the order you put the leagues in, most important first: with *n* leagues
the first weighs *n*, the next *n* − 1, and the last 1. Or give your own
numbers with `--leagues <id>:<weight>`; a weight of 0 ignores that league.

A player's score is:

- **plus** the league's weight for every league where he is *yours*, and
- **minus** the league's weight for every league where he is *your opponent's*.

Above 0, root for him. Below 0, root against him. Exactly 0, with him on both
sides, is neutral. Only starters count; a player on a bench, or in an empty
slot, does not.

**Best ball leagues are counted too.** Nobody sets a lineup there: Sleeper picks
each team's best one after the games. So every player on your roster who can
fill a starting slot is yours, and every one on your opponent's roster is
theirs, each at the league's full weight. Players on injured reserve or a taxi
squad are left out. The report marks the league "best ball" and adds one note:
"Best ball: his points count only if he makes the best lineup." You want his
points either way, but nobody can say before the games whether they will count.

**A worked example.** Three invented leagues, in order of importance, so
the weights are 3, 2 and 1. The first two list starters. Margin League is best
ball, so it lists rosters:

| League | Weight | Yours | Your opponent's |
|---|---|---|---|
| Quill Cup | 3 | Avery Quill, Cato Wren | Bram Ostler |
| Ink Bowl | 2 | Avery Quill | Cato Wren |
| Margin League | 1 | Bram Ostler | Avery Quill, Cato Wren |

| Player | Sum | Verdict |
|---|---|---|
| Avery Quill | 3 + 2 - 1 = +4 | root for |
| Bram Ostler | -3 + 1 = -2 | root against |
| Cato Wren | 3 - 2 - 1 = 0 | neutral |

Avery is yours in the two heaviest leagues and against you in the lightest,
so he is worth rooting for. Bram is yours only in the lightest league and
against you in the heaviest. Cato is yours in the heaviest league and against
you in the other two, which cancel it out. A big weight on one league has the
same effect as "my top league always wins": give it a 10 and it outvotes the
rest.

`tests/rooting-readme.test.mjs` runs this example through the same code the
command uses, so the table cannot drift from what the report returns.

### Running it

```bash
fantasy-pressbox rooting --username quillfan
```

In a terminal it lists your leagues and asks for their order of importance
(Enter keeps the order shown). Without a terminal it uses the order Sleeper
returned them in, and says so. It finishes by printing the command that
repeats the same report without a question.

| Option | What it does |
|---|---|
| `--username <name>` | Whose Sleeper leagues to read. |
| `--leagues <list>` | Which leagues count, without asking. `111,222` lists them in order of importance (the first weighs most); `111:3,222:1` gives each its own weight, 0 or more (every league needs one, or none does). `111@4` names your team by roster id, for use **without** `--username`. |
| `--week <n>` | A specific week instead of Sleeper's current one. |
| `--html` | Save the report as a web page instead of printing it: `rooting-week-<n>.html` here, or the `--out` file. The terminal shows the page's path and the command that saves it again. |
| `--out <file>` | Also save the report to this file: the plain text, or with `--html` the page. |

With only league IDs and no username, it asks which team is yours in each
league, or reads it from `<id>@<roster id>`. Every other option belongs to the
league editions, and `rooting` refuses it rather than ignore it.

The report starts with the leagues it counted, each with its letter, weight,
your team and your opponent (and in a playoff week whether the title is still
in reach). Then come the players on both sides, who to root for and against by
group, and who is neutral, one line each, then the leagues it left out. The
command printed after `--html` keeps `--html` (and `--out`), so it saves the
same page again.

### What is left out, and why

Every league you play in is either counted or listed as left out with its
reason; none disappears silently.

| Left out | Why |
|---|---|
| Not started | The league has not finished its draft, so nobody has a lineup yet. |
| No opponent this week | A bye week, or a format with no head-to-head games, such as guillotine. There is nobody to root against. |
| No team | You have no team in that league. |
| Empty lineup | Your lineup for the week is empty. |
| No usable players | In a best ball league, you have no active player who can fill a starting slot. |
| Weight 0 | You chose to ignore it. Nothing more is fetched for it. |
| Not in `--leagues` | You named some of your leagues and not this one. |
| Could not be read | Sleeper failed on that league. The others still count. |
| Another season | The league ID is from another season (a dynasty league gets a new ID every year). Use this season's league ID. Nothing more is fetched for it, and you are not asked for your team in it. |

Names that come from Sleeper (players, leagues, teams, managers) are printed
with control characters removed. Sleeper's user record also carries an email,
phone number, real name and token; none of those is ever read, kept or printed.

---

## Two ways to write the posts

### Paste it yourself (free)

The default. Fantasy Pressbox writes a prompt file; you paste it into ChatGPT
or Claude in your browser and copy the answer back. Costs nothing beyond
whatever chat account you already have.

The trade-off is two copy-and-paste steps each week, and you need to run
`record` afterwards for the project to remember what was published.

### Let it write (paid API)

Add an API key to your league's `.env` — or re-run `fantasy-pressbox init` and
choose Claude or ChatGPT — then add `--generate` to any command:

```bash
fantasy-pressbox recap --generate
```

The finished posts are written straight into the `output` folder, the reply is
saved and any predictions or rankings in it are recorded automatically, and
every post is length-checked.

An API key is **not** the same as a ChatGPT Plus or Claude Pro subscription.
It's a separate developer account that bills per use. See
[what it costs](#what-it-costs).

---

## Configuration

Two kinds of settings, in two places:

- **Your league's own settings** live in your league folder: `.env`,
  `config/rookie-draft.yml`, `config/guillotine.yml`, `config/rivalries.yml`,
  `config/storylines.yml`, `config/voice.md` and your prospect board.
  Setup writes the first ones for you.
- **The house style** — `config/editorial.yml`, `config/rankings.yml` and the
  prompts — ships with Fantasy Pressbox. To change it for one league, put a
  file of the same name in that league's folder (below). Never edit the
  installed copies: an update replaces them.

`fantasy-pressbox doctor` shows where your league files were read from and
names every override, so you can always tell which settings are in force.

### `.env` — your league and your keys

Created by `init` in your league folder. Holds your league ID, the league
format, any API keys, and a few overrides. Never share or commit this file.
Every available setting is documented in `.env.example`, which ships with the
package.

**`LEAGUE_FORMAT`** is `dynasty`, `redraft` or `guillotine`. Setup always
fills it in. Left empty, the tool works it out from Sleeper: dynasty, redraft,
or guillotine if Sleeper runs the league as Chopped. A guillotine league your
commissioner runs by hand, or a Chopped league with eliminations turned off,
has to be set here. What you set always wins. See
[What your league format changes](#what-your-league-format-changes).

**`LEAGUE_FIRST_SEASON`** is the year of the league's first season. Every
edition tells the writer which season of the league this is, so a first
edition of Fantasy Pressbox is never written up as the league's first year.
Leave it empty and the tool asks Sleeper once, following each season back to
the one it was renewed from, and keeps the answer in `data/league-history/`.
Set it for a league that was recreated rather than renewed (Sleeper sees only
the new league) or an ESPN league (ESPN reports no earlier seasons). Setup
shows what Sleeper says and asks.

**`LAST_PLACE`** says how your league decides who finishes last. Sleeper reports
none of it, so it is only known if you write it here. Leave it empty and nothing
is said about last place. To choose a value: in your losers bracket, does the
team that scores less move on, or the team that scores more? Or do your two
lowest regular-season teams add up their points over the playoff weeks?

| Value | What it means |
|---|---|
| `losers-bracket-lower-score-advances` | The losers bracket decides last place, and the team that scores less moves on. The last-place game is the bracket's final. |
| `losers-bracket-higher-score-advances` | The losers bracket decides last place, and the team that scores more moves on. The last-place game is the one for the lowest place, which can be played before the last week. |
| `bottom-two-total-points` | The two lowest regular-season teams add up their points over every playoff week, and the lower total finishes last. |

Any other value stops the command. Setup does not ask about it, but keeps what
you wrote. It has no effect in an ESPN league or a league with no playoffs.
`doctor` says what is declared.

With either losers-bracket value, the lower scorer of the last-place game
finishes last. If the scores and Sleeper's next round show the other team moved
on, the edition warns you that the value may be the wrong way round, and still
goes by what you wrote.

With `bottom-two-total-points`, every playoff preview and recap says where the two
teams' totals stand, who is behind and, once the last week is scored, who finished
last. A week on a bye counts, because Sleeper scores those teams too. It goes in
the two teams' game post in a week they meet, and otherwise in a short
`LAST-PLACE BATTLE` post of its own. If a playoff week is not on file, the edition
gives no totals and tells you which week to save. Totals that end level name
nobody: Fantasy Pressbox does not know how your league breaks the tie.

### Overriding the house style for one league

Copy the file you want to change into your league folder at the same relative
path, and edit the copy:

- `config/editorial.yml` and `config/rankings.yml` are layered over the shipped
  ones, so your copy only needs the settings you are changing. A list like
  `ranking_emoji`, or a weight set, replaces the shipped one whole.
- `prompts/<name>.md` replaces the shipped prompt of that name; every other
  prompt still comes from the package.

`doctor` names each override it finds, and warns about a prompt file whose name
matches no shipped prompt (it would never be read).

### `config/editorial.yml` — how it sounds

- `tone` and `roast_intensity` — the voice
- `refer_to_last_season` — `true` or `false`: whether an edition may
  [refer to last season](#last-season-in-this-seasons-editions)
- `output.sleeper_max_chars` — the per-post character limit
- `output.include_emoji` — emoji on or off everywhere
- `ranking_emoji` — the emoji next to each rank, covered just below
- `awards` — which weekly awards can be handed out
- `banned_phrases` — filler you never want to see printed

### 🥇 Changing the rank emoji

This is the setting people most want to change, so it gets its own section.

Every team gets an emoji based on where it ranks. The emoji shows up twice —
beside the team in its own post, and beside it again in the tier list that
closes the edition:

```
🥇 1. KICKOFF KINGS ↑2
🥈 2. BENCH MOB —
💩 12. LOWERED EXPECTATIONS ↓8
```

**To change them, create `config/editorial.yml` in your league folder with
this block:**

```yaml
ranking_emoji:
  1: "🥇"
  2: "🥈"
  3: "🥉"
  4: "🔥"
  # ...and so on
```

The number on the left is the rank. The emoji on the right is what prints for
whoever finishes there. Keep the quotes, save the file, done — there is
nothing to reinstall or restart.

**See exactly what you'll get** before generating anything:

```bash
fantasy-pressbox doctor
```

It prints your finished table against your real number of teams:

```
  Rank emoji         1🥇  2🥈  3🥉  4🔥  5😤  6👀  7🤨  8🎲  9🫠  10💩  11💩  12💩
```

**Things worth knowing:**

| If you… | Then… |
|---|---|
| Have more teams than emoji | The last emoji repeats, and `doctor` warns you |
| Have an 18-team league | The default already runs to 18 — guillotine leagues usually start that big, so nothing repeats |
| Have fewer teams than emoji | The extras are simply never used |
| Write your own list | It **replaces** the default completely — no leftovers mixed in |
| Want no emoji at all | Set `include_emoji: false` under `output:` (or `INCLUDE_EMOJI=false` in `.env`) and the whole scheme switches off. For a single run, add `--emoji none` |
| Put one that is not an emoji in the list | It is refused, naming the rank. Each entry must be exactly one emoji |

`doctor`'s "Rank emoji" line shows which of the three modes is in force:
`default` (the shipped table), `custom` (a `ranking_emoji` table of your own)
or `none`.

**A few ideas**

Kinder to the bottom of the table:

```yaml
ranking_emoji:
  1: "🏆"
  2: "🥈"
  3: "🥉"
  4: "📈"
  5: "📈"
  6: "➖"
  7: "➖"
  8: "➖"
  9: "📉"
  10: "📉"
  11: "🧊"
  12: "🧊"
```

Same emoji for everyone, so the ranking number does the talking:

```yaml
ranking_emoji:
  1: "🏈"
```

Bigger than 18 — just keep going:

```yaml
ranking_emoji:
  1: "🥇"
  # ...
  19: "💀"
  20: "💀"
```

Because the emoji are read from config rather than written into the prompt,
changing them changes every edition from that point on: rankings, previews and
recaps alike.

### `config/rankings.yml` — how teams are judged

- `weights` — how much each factor counts. There is one set per league format
  (`dynasty`, `redraft`, `guillotine`) plus one for `future-stock`, and each
  set must add up to `1.0`. The `guillotine` set is a different list on
  purpose: in that format you do not need the most points, only to not be
  last, so it weighs a team's weekly **floor**, its bye-week exposure and its
  remaining FAAB — and weighs dynasty value and draft capital at nothing at
  all.
- If you override a set, write out every line it needs. A partial set replaces
  the whole thing rather than merging into the default, so five lines means
  five.
- `preset` — what your league ranks for, in one line of your league folder's
  own `config/rankings.yml`, such as `preset: rebuild`. Leave it out and the
  league ranks on `balanced`, the sets under `weights`, exactly as before.

  | Format | Presets |
  |---|---|
  | dynasty | `balanced`, `win-now`, `rebuild` |
  | redraft | `balanced`, `win-now` |
  | guillotine | `balanced` |

  `win-now` leans on this season's lineup and title chances. `rebuild` leans on
  what the roster is worth long term and the picks still to come. The values
  are under `presets` in the shipped file, with the reasoning for each. They
  are editorial guidance, like every weight here. The posts may say what the
  league ranks for but never print the numbers. A preset your league's format
  does not have is refused, naming the ones it does have. So is a preset
  together with your own `weights.<format>` for the same format, because
  nothing should silently win: pick one.
- `weekly.max_normal_movement` — how far a team normally moves in one week.
  One Sunday is a small sample, and the rankings should act like it. When the
  last recorded ranking is older than last week, the cap is multiplied by the
  weeks the arrows span.
- `strength.dynasty`, `strength.redraft` and `strength_inputs` — the weights
  and the window of the [strength rating](#the-strength-rating). A preset
  carries its own weights for these too. Same rule as `weights`: each set adds
  up to `1.0`, and a league that writes its own `strength.<format>` cannot also
  name a `preset` for that format.
- `age_curves` — for each of `QB`, `RB`, `WR` and `TE`, the age at which a
  player is at `peak`, starts to `decline`, and hits the `cliff` (the first age
  of each stage; the stage before `peak` is `rising`). The shipped curves are
  editorial judgement, written out with their reasoning in the file. Your
  league's file can change them: ages are whole numbers from 15 to 50 that
  rise from `peak` to `cliff`, and there is no curve for a defense. The
  five-year plan and the dynasty trade report both read them.
- `trade` — `per_game_weight` and `projection_weight` (both `1` by default):
  how the trade report decides who would start for a side. It ranks every
  rostered player on a blend of his points per game *played* this season (a
  game he missed is not a 0) and Sleeper's projection for the week the trade
  lands in, never on the lineup a manager happened to set. Only the ratio
  matters; `1` and `0` ignores projections. A player on a bye, or projected not
  to play, is ranked on his per-game average and marked. A league without
  projections (ESPN) falls back to per-game averages, and says so. A
  contingent backup (below) is ranked on his projection alone, none counting
  as 0.
  `projection_split_share` (`0.3` by default, above 0 and no more than 1):
  each moved player's projected points a week for the rest of the regular
  season are shown as one figure, or split where Sleeper's weekly projection
  changes level by more than this share for two weeks or more ("about 8.2 a
  week through week 8, about 4.0 a week from week 9"). The report also lists
  the weeks he started, and calls him a contingent backup when every one came
  while a player above him on today's depth chart did not play; his points
  from those games are shown as a fill-in figure, never as his expected
  output.

### The strength rating

The rankings are written by the AI under the weights above. The strength
rating is different: a number from 0 to 100 for every team that Fantasy
Pressbox **computes itself** from your saved data, so the same data always
gives the same number and you can check it. The weekly, preseason and
postseason rankings and the future stock carry it, and the posts may quote it
and its parts as evidence. It is never the only reason given for a rank.
Guillotine leagues get none: their survival rankings judge the floor, which is
a different question.

| Part | What it measures | Leagues |
|---|---|---|
| `lineup` | Points of the best lineup the roster could have fielded, over the last four settled weeks | dynasty, redraft |
| `depth` | Points the bench would have supplied if each week's two best starters were missing | dynasty, redraft |
| `market_value` | The trade market's value of the roster today | dynasty, redraft |
| `age_window` | How old the starters are against the rest of the league at the same positions (younger is better) | dynasty, Sleeper only |
| `draft_capital` | The priced future picks the team holds | dynasty, Sleeper only |

Each part ranks the teams and scores them from 100 for first to 0 for last,
and the rating is the weighted average of a team's scores, so it says where a
team stands in its own league, not how good it is in absolute terms. For
example, a team that ranks first in lineup but last in market value, with
weights of 0.6 and 0.4, rates 60 on those two parts. A part your league cannot supply (no settled
week yet in the preseason, no trade values, or the traded picks and player ages ESPN does not
give) is listed as `unavailable` with its reason and the other weights are
scaled back up to `1.0`. A missing part is never counted as 0. The formula is in
[docs/editorial-model.md](docs/editorial-model.md#the-team-strength-rating).

### The five-year plan

```bash
fantasy-pressbox five-year-plan --team "Punt Intended"
fantasy-pressbox five-year-plan --team 3
```

A dynasty edition about **one** team, chosen with `--team`. It is an outlook
built from facts, not a prediction. The only things it carries forward are the
calendar (every player is a year older each season) and the picks already
issued. It gives the AI, for this season and the four after it:

- **Ages and stages.** Each rostered player's age in each season, and whether
  he is `rising`, at `peak`, `declining` or past the `cliff` for his position,
  on the `age_curves` above. With the shipped curves a 29-year-old running back
  is declining and a 29-year-old quarterback is at peak. A player Sleeper gives
  no age for is listed without one, with the reason.
- **Roll-ups.** In each season, how many of today's starters are past their
  position's decline age, and how much of today's starter production comes
  from players still before their cliff.
- **Picks.** The picks the team holds for each draft. A draft that has already
  been held, or one no pick of which has been traded or priced (so whether
  it is issued is not known), is `unavailable` with that reason, never an empty list.
- **Today.** The team's strength rating and its parts, its place in the
  standings, and its roster's market value.

There are no projected points, records or titles. The post describes the
team's contention window and the options open to it (who to sell before a
cliff, which picks are its currency, when to hold), each tied to a fact.

It refuses to run, saying why, in a redraft or guillotine league, on an ESPN
league (traded picks are not read, so who holds which pick is not known), and
when `--team` is missing, names no team, or names more than one. It is not
part of the weekly routine. The prompt file is
`prompts/five-year-plan.md`; the file it writes carries the team's roster id,
so two teams' plans for the same week do not overwrite each other. `record`
keeps one plan a week, so saving a second team's replaces the first, and says so.

### `config/guillotine.yml` — who has been chopped

Guillotine leagues only. Setup puts an empty one in your league folder. It
holds one thing: the elimination ledger, a list of which week chopped which
team.

```yaml
eliminations:
  1: "Bye Week Blues"
  2: "Faab Hoarders"
```

**If Sleeper runs your league (Chopped), leave it empty.** Each chop is read from
Sleeper. A week Sleeper has not posted yet is reported as **not resolved**. Write
a week down only to correct one.

**If your commissioner runs it, write every week down.** The same goes for a
Chopped league with eliminations turned off. Sleeper has no record of these
chops. For a week you leave out, Fantasy Pressbox takes the lowest scorer, but
only once that roster has lost its owner or its players. That depends on your
commissioner having done the work, on time. Until then the week is **not
resolved**, naming the team that scored lowest.

**When the file and Sleeper differ, the file wins** for that week. The team
Sleeper named stays in the league unless the file has it in another week.
`doctor` prints a warning that names both teams. It does the same when the file,
or Sleeper, names a team that was not that week's lowest scorer. One of the two
is wrong, so check the week in Sleeper, then correct or delete the line.

Run `fantasy-pressbox doctor` after editing to see the ledger it read.

### `config/rookie-draft.yml` — how the rookie draft is ordered

Dynasty leagues only. Setup writes this from your answers; edit it to change
them. Sleeper does not say how your rookie draft is ordered, so until a rule is
here, Fantasy Pressbox will not project where any pick lands, and `tank-watch`
refuses to run. The rule is a list of groups that pick in turn:

```yaml
order:
  - teams: non_playoff      # the teams that miss the playoffs pick first...
    sort: max_points_for    # ...ordered by max points-for...
    direction: ascending    # ...lowest first
  - teams: playoff
    sort: max_points_for
    direction: ascending
```

`teams` is `non_playoff`, `playoff` or `all`. `sort` is `max_points_for`,
`points_for` or `record`. `direction` is `ascending` (lowest first) or
`descending`. How many teams are in each group comes from your league's number
of playoff teams in Sleeper. A `lottery` sort is recognised but not supported
yet, so a league with one can't be projected. A value that isn't on these lists
stops the command and lists the valid ones.

The same file says how the rounds after the first are ordered:

```yaml
rounds: linear    # or snake
```

`linear` repeats round 1's order every round (the team at 1.07 also picks
2.07); `snake` reverses it in even rounds (1.07 is followed by 2.06 in a
12-team league).

And when the tank watch opens:

```yaml
tank_watch:
  start_week: 8    # the first completed week it covers
```

Leave `start_week` empty to open it at the middle of the regular season (after
week 7 when the playoffs start in week 15). Before then `tank-watch` refuses and
tells you when it opens; `--early` runs it anyway. Each tank watch saves its
projection under `data/tank-watch/`, and the next one reports how every pick
has moved since.

Run `fantasy-pressbox doctor` after editing to see the rule in plain words.

With a rule declared, the trade report grades a traded pick for next season's
draft at its projected slot, for example 1.07. If the pick's original team is
on the playoff bubble, the report also gives the slot the pick would jump to
if that team crossed the line, and names the prospects your board ranks near
that slot. Without a rule, the report won't say where any pick lands.

### `config/prospects.<year>.yml` — who headlines the rookie class

Dynasty leagues only, and optional. Nothing in Sleeper or the trade market
knows the college players, so the rookie class is whatever **you** write down,
with where each claim came from. Fantasy Pressbox never ranks prospects itself
and does not ship a board: a board is your sourced opinion, and one shipped
with the package would go stale between releases.

To start one, copy the example board that ships with the package (all invented
names; setup prints its full path) into your league folder as, for example,
`config/prospects.2027.yml`, and fill it in. It needs `draftYear`, an `updated`
date, and ranked entries, each with `rank`, `name`, `position`, `school`, an
optional short `note`, and a `source` (a publication and/or URL).

A missing source, a repeated rank, or a missing `updated` date stops the command
with a message naming the entry. A prospect who isn't on the board is not
discussed. `doctor` reports the board's age and warns once it is **over 45
days old** — boards move fast in draft season, so refresh it.

### `config/rivalries.yml` — who your league's rivals are

Optional, and any league format. A rivalry is **your** call: Fantasy Pressbox
never works one out from results, and it ships none. Copy the commented example
that comes with the package (`config/rivalries.yml` in the installed package's folder) into
your league folder's `config/` and list the pairs:

```yaml
rivalries:
  - teams:                  # exactly two, one per line
      - Bye Week Blues      #   a team name as the platform shows it,
      - Punt Intended       #   or a roster id such as 3
    name: The Invented Cup  # optional, up to 60 characters
    note: Started over a waiver claim.   # optional, one line, up to 200
```

- **A rename keeps the rivalry.** Teams are matched to rosters the same way
  `guillotine.yml`'s are, so a team that changes its name is still the rival.
  A roster id works too.
- **A mistake stops the command, naming the rivalry** by its place in the list
  (`rivalry 2`): a team that is not in the league, a name that has meant more
  than one team, a pair of the same team, or the same pair written twice. The
  message never repeats your name or note.
- **Teams go one per line, not in `[brackets]`:** the file reader has no
  bracket syntax and says so if you try. A name with a colon or `#` in it goes
  in "double quotes".
- **Your words stay yours.** The name and note are about real people, so they
  live only in your league folder and in a league file you export yourself
  (`export-league` carries `config/rivalries.yml`); they are never part of the
  package.
- **`doctor` checks them** against the league's teams and lists any rivalry
  that no longer resolves (a team that left, a name that was misspelt).
- **What the editions do with them.** In the preview and the recap, a matchup
  between rivals is written one step hotter than `roast_intensity` (light to
  medium, medium to scorched), and that post alone. It is given your name and
  note and the pair's head-to-head record from the weeks you have saved, in any
  season ([`--fetch`](#a-season-in-one-file) adds an earlier one): wins,
  points, the last meeting, the streak and the biggest margin. With no meeting
  saved, it gets no record at all, never 0-0. A trade between rivals is marked
  as one in the trade report, and graded like any other. Survival editions
  have no matchups, so they leave rivalries out.

### `config/storylines.yml` — what a season was about

Optional, and any league format. These are your own words about a season, for
its [season summary](#a-season-in-one-file). Fantasy Pressbox never writes one:

```yaml
storylines:
  2025:
    - Punt Intended started 0-5 and won it all.
    - "The trade nobody forgave: two firsts for a kicker."
```

- **Up to 8 lines a season, 200 characters each.** A line with a colon or `#`
  in it goes in "double quotes". A line cannot hold both `"` and `'`.
- **A mistake stops the command, naming the season and the line** by its place
  in the list (`2025, storyline 2`). The message never repeats your words.
- **Your words stay yours.** They live in your league folder, in the summaries
  saved there, in a league file you export yourself, and in the prompts of next
  season's editions, which
  [may use them](#last-season-in-this-seasons-editions).

### `config/voice.md` — how your publication sounds

Optional, and any league format: a short guide to the voice you want, and up to
three sample passages written in it. Copy the commented example that comes with
the package (`config/voice.example.md` in the installed package's folder) into
your league folder as `config/voice.md`, and write your own:

```markdown
Dry and unhurried. Short sentences. State the score, then the one detail that
makes it worse.

## Sample 1

Punt Intended won by two points and left thirty on the bench.
```

Every edition is then written in that voice, in any season, and the command
prints how many characters it adds to the prompt. It is saved with your league,
and `export-league`, `import-league` and `migrate` carry it.

- **Everything before the first `## Sample` line is the guide**, up to 1,000
  characters. Each `## Sample` line starts one sample, up to 3 of them and 800
  characters each. Any other heading is part of the text around it, and anything
  inside `<!-- -->` is ignored.
- **You choose the samples.** Nothing is picked from your saved editions.
- **It sets the style and nothing else.** The AI is told to match the samples'
  rhythm and attitude, to copy nothing from them, and to take no fact from them.
  The house rules still win: real numbers only, roast decisions and not people,
  post length and layout. Your guide wins over `tone`, and `roast_intensity`
  still decides how hard.
- **A mistake stops the command, naming the section** (`sample 2`) and, when it
  is too long, its length and the limit. The message never repeats your words.
- **Your words go to the AI with every prompt**, the guide and all the samples,
  whether you paste the prompt or use `--generate`. A sample can be about real
  people, so choose ones you are happy to send. Otherwise they are only in your
  league folder and in a league file you export yourself.
- **If your league folder has its own `prompts/system.md`**, the AI gets your
  voice with a short note, but not the full rules for using it. Copy the shipped
  file again and redo your edits to get them.
- **`doctor` says whether a voice is declared**, how long the guide is and how
  many samples there are.

### Trade values — fetched for you

The trade report quotes market values from
[FantasyCalc](https://fantasycalc.com), queried for your league's format,
team count and scoring. Nothing to configure. The first `transactions` run
for a week saves the values in `data/market/`, and every later run for that
week reuses them, so a re-run grades against the same numbers rather than
whatever the market says that afternoon. `--refresh-market` fetches them
again. If FantasyCalc can't be reached the edition still runs, and the model
is told not to quote any value.

The market is one input to a grade, not the grade. Each side's total is quoted
with the single most valuable thing in it, and the model weighs fit first for
a contender: a trade that changes none of its projected starters is graded as
a depth move, on how often the starters it backs up have missed games, not on
the total. Availability and age-curve stage count against the side taking on
the older or less available players, a side flagged as a possible tank is
graded on its draft position, and a dynasty league's declared ranking preset
(`win-now` or `rebuild`, see `config/rankings.yml`) tilts the close calls. The
gap between the two grades has to match how close the verdict calls the trade.
A backup quarterback who starts only when the player above him is out counts
as insurance, not superflex depth.

FantasyCalc's data is for **non-commercial use only**, and its
[terms of use](https://fantasycalc.com/terms-of-usage) require its name and a
link to FantasyCalc.com beside its values. Fantasy Pressbox adds that credit: an
edition that carries market values tells the model to end any post quoting one
with `Values: FantasyCalc (fantasycalc.com)`, and the length check reports a post
that quotes a value without it. The line counts toward the post-length limit.
This applies to Sleeper and ESPN leagues alike.

### Bye weeks — shipped with the package

Guillotine editions weigh how many of a team's starters are on bye in the
coming weeks. Sleeper has no bye-week data, so the package ships a table of
the season's bye weeks (`config/bye-weeks.<season>.yml`), taken from the real
NFL schedule published by [nflverse](https://github.com/nflverse/nflverse-data/releases/tag/schedules)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (reduced to each
team's bye week). The maintainer regenerates it each season once the schedule is
out. If your season's table is missing, the guillotine editions stop and say
so rather than pretend nobody has a bye — update the package
(`npm install -g fantasy-pressbox`) to get it.

### `prompts/` — what it writes

One Markdown file per edition, plus `system.md`, which defines the voice and
the rules the AI is not allowed to break. If you want a different structure,
a different number of posts, or a different house style, override them in
your league folder (see above) — they are just instructions, in English.

A few passages only apply to some league formats. They sit between
`<!-- format: dynasty -->` and `<!-- end format -->` lines, and are left out of
the prompt for any other format. Keep those lines intact in your copy. The same
goes for `<!-- length: short -->`, `<!-- length: full -->` and
`<!-- end length -->`, which hold the short and longer layouts. A copy with no
short layout [builds full](#short-posts-or-longer-ones).

---

## Where files go

```
~/leagues/my-league/     your league folder: everything that is yours
├── .env             your settings and keys (never share it)
├── config/          your league's own settings, plus any overrides
├── prompts/         (optional) your prompt overrides
├── data/            your league's saved history
│   ├── raw/           exactly what Sleeper returned
│   ├── snapshots/     each week, analyzed and frozen
│   ├── rankings/      every ranking you've published
│   ├── predictions/   every pick you've made
│   ├── tank-watch/    the draft order each tank watch reported
│   ├── market/        the trade values each week was graded against
│   ├── editions/      the whole reply of each edition you recorded, recaps too
│   ├── season-summary/ each finished season in one file (built again any time)
│   ├── league-history/ how many seasons the league has run (safe to delete; asked again)
│   ├── player-stats/  each player's settled NFL weeks (safe to delete; asked again)
│   ├── player-projections/ the projections each week read
│   └── cache/         the NFL player list (safe to delete; re-downloaded)
└── output/          the files you paste into a chat, and the finished posts

fantasy-pressbox     the installed package: read, never written to
├── config/          the shipped defaults, templates and bye-week tables
└── prompts/         the instructions given to the AI
```

`data/` is the publication's memory. Deleting it loses your movement arrows and
prediction history, so leave it alone, and back it up with the rest of the
league folder if the history matters to you.

### One folder per league

One install serves as many leagues as you like, each in its own folder, with
nothing shared between them:

```
~/leagues/my-dynasty/            ~/leagues/office-guillotine/
├── .env                         ├── .env
├── config/                      ├── config/
│   ├── rookie-draft.yml         │   └── guillotine.yml
│   └── prospects.2027.yml       ├── data/
├── data/                        └── output/
└── output/
```

- **Make one:** `fantasy-pressbox init --workspace ~/leagues/my-dynasty`.
  Setup never writes a league into the package.
- **Use one:** run commands from inside it, or from anywhere with
  `--workspace ~/leagues/my-dynasty`.
- **Outside a league folder nothing runs.** A folder without a `.env` is not a
  league, so `recap` there stops and tells you to run `init`, rather than
  starting a second, empty history in the wrong place.

### Moving a league

`migrate` copies a league into a new or empty folder:

```bash
fantasy-pressbox migrate ~/leagues/my-dynasty
fantasy-pressbox doctor --workspace ~/leagues/my-dynasty
```

It copies `.env`, your league settings and overrides, and all of `data/` and
`output/` — rankings history, snapshots (which remember renamed teams),
predictions, tank-watch projections and saved trade values. It only copies:
nothing is removed, so check the new folder with `doctor`, run a week from it,
and only then delete the old one yourself.

This is also how you move a league you were running from a clone of the
repository (from before league folders existed) into a folder of its own: run
`node src/cli.mjs migrate ~/leagues/<name>` from the clone.

### Starting the next season

Sleeper gives a league a new ID every season. When the old season is over and
the new league exists, move the same folder to it, so next year starts with its
history:

```bash
fantasy-pressbox next-season 000000000000000002    # the new season's league ID
```

It checks that the new league is this one, renewed. Then it shows what will
change and asks. If a week of the old season is not saved yet, it offers to run
`catch-up` first, or stops and tells you how.

- **What changes:** the league ID in `.env`, with any season or week you had set
  there, and one line in `config/seasons.yml` for the season that ended. If you
  listed eliminations in `config/guillotine.yml`, that file is renamed to
  `config/guillotine.<old season>.yml`. One file is added under `data/`: the old
  season's [summary](#a-season-in-one-file). Everything else in `data/` and
  `output/` stays as it is. If the summary cannot be built, the command says why
  in one line and moves the league anyway.
- **A league you made again from scratch** is not linked to the old one on
  Sleeper. Add `--recreated` to say it is the same league.
- **An ESPN league** keeps its ID, so run `next-season` without one.
- `--yes` skips the question. If the command is interrupted, run it again.

### A season in one file

`season-summary` prints a finished season's facts and saves them in
`data/season-summary/<season>/summary.json`. `next-season` does it for you.

```bash
fantasy-pressbox season-summary                  # the season that just ended
fantasy-pressbox season-summary --season 2025    # an earlier one on file
fantasy-pressbox season-summary --season 2024 --fetch    # one from before you had Fantasy Pressbox
```

- **What is in it:** the champion and runner-up, the playoff teams, the final
  regular-season standings, the highest score, the biggest blowout and the
  closest game, your first ranking against the finish, your picks right and
  wrong with the best and worst call, each declared rivalry's meetings, and your
  [storylines](#configstorylinesyml--what-a-season-was-about). A guillotine
  league has its chop order and last team standing instead of a champion and
  standings.
- **Nothing is guessed.** It comes from the weeks, rankings and picks you saved.
  What cannot be worked out is listed under "Not known" with the reason.
- **Teams go by their name at the season's end,** and never by a manager's
  username. A team that never took a name is `Roster 4`.
- **A season still under way is refused.** For the season your league is on, the
  command asks Sleeper whether it is over and for the bracket. An earlier one is
  read from your folder alone, unless you add `--fetch`.
- **`--fetch` fills in an earlier season** (Sleeper only). It finds that season's
  league ID in `config/seasons.yml`, or through Sleeper's own link from each
  season to the one before, and saves the weeks you do not have under that year.
  It adds the ID to `config/seasons.yml`. Weeks already settled and this
  season's files are not touched. If it is interrupted, run it again. Your
  rivalry records then count that season's games.
- **What `--fetch` cannot bring back** is listed under "Not known": your rankings
  and picks, that season's trade values, and names teams used and dropped. The
  season is read in the format Sleeper gives it, not your `LEAGUE_FORMAT`. To
  build a fetched season's summary again, keep `--fetch`: it fetches no saved
  week twice, and without it the league's own settings are not known.
- **Run it again any time.** The new summary replaces the old one, and your
  saved weeks are never changed.

### Last season in this season's editions

With a summary on file for the season just before this one, the rankings,
previews and recaps (and their guillotine versions) may refer to it, at most
twice in an edition. The command says so in one line when it builds the prompt.

- **Only the summary is used.** The AI is told to state nothing it does not say,
  and to use your storylines without adding to them. Earlier champions are
  included when those seasons have a summary too.
- **A renamed team** goes by its name now, with last season's beside it.
- **A team whose manager's name is not the same** is marked, so last season is
  credited to the team and never to whoever runs it now.
- **Movement arrows never cross seasons.** A new season starts with none.
- **To turn it off,** put `refer_to_last_season: false` in your league folder's
  `config/editorial.yml`. Without a summary the setting does nothing.
- **If you have your own `prompts/system.md`,** it keeps working, but it still
  tells the AI that nothing from an earlier season is on file. To change that,
  copy the shipped file again and redo your edits. Your own copy of
  `weekly-power-rankings.md` or `survival-rankings.md` likewise still calls each
  season's first ranking the first Fantasy Pressbox edition.

### A league file

`export-league` saves a league as one file you can keep, send to another
machine, or open on [fantasypressbox.dev](https://fantasypressbox.dev):

```bash
fantasy-pressbox export-league                       # output/<league-name>.fantasy-pressbox.json
fantasy-pressbox import-league my-league.fantasy-pressbox.json --workspace ~/leagues/my-league
```

The file holds `data/` (except the player list in `data/cache/`) and the
league's settings from `.env` and `config/` (including `config/rivalries.yml`,
`config/storylines.yml` and `config/voice.md`, which are your own writing and can
be about real people, so send the file only to people you would tell). It never holds your AI keys, ESPN
cookies, `AI_PROVIDER`, `AI_MODEL`, `DATA_DIR`, `OUTPUT_DIR` or `DEBUG`: those
lines are dropped as `.env` is read, and `export-league` lists the ones it left
out. For an ESPN league, the saved pages go in without their members' IDs and
names.

Sleeper gives a league a new ID each season. If your folder holds earlier
seasons, `config/seasons.yml` can say which ID each one came from, one line a
season with the ID in quotes, such as `2025: "000000000000000001"`. The file
carries it, and `doctor` lists the seasons on file with their IDs. Version 0.6.1
and older cannot open a league file that names an earlier season's ID, holds
`LAST_PLACE`, or has a season summary, storylines or a voice, and version 0.7.0
cannot open one with a season summary, storylines or a voice: update the package first. They can
open any other.

`import-league` writes a new league folder from the file; add your AI
key to its `.env` again if you use `--generate`.

---

## Troubleshooting

**`command not found: node`**
Node isn't installed, or this terminal window was opened before you installed
it. Close the window, open a new one, try again. If it still fails, reinstall
from <https://nodejs.org>.

**`command not found: fantasy-pressbox`**
The install didn't finish, or it put the command somewhere your terminal
doesn't look. Run `npm install -g fantasy-pressbox` again and read its last
lines; open a new terminal window afterwards.

**`... is not a league folder: it has no .env file`**
You ran a command outside a league folder. Change into your league's folder,
pass `--workspace <folder>`, or run `init` to set a new one up.

**`No SLEEPER_LEAGUE_ID found`**
The league folder's `.env` has no league ID. Run `init` on that folder again.

**`Sleeper has no league with ID ...`**
The ID is wrong. Open your league in a web browser and copy the long number
out of the address bar. Make sure it's your *league* ID, not your user ID.

**`Could not reach Sleeper`**
Check your internet connection. Sleeper may also be briefly down — wait a
minute and try again.

**Week 1 works but this week is empty**
The games haven't been scored yet. Sleeper fills scores in as they happen. The
tool warns you when a week has no scores rather than inventing them.

**The movement arrows look wrong**
Check the line `Measuring movement against "..." rankings.` near the top of the
command's output. If it names an older week than last week's, a `record` was
missed, and the warning after it names the weeks with no ranking; see
[Don't skip `record`](#dont-skip-record).

**`record` refuses a team name**
A name in your file matches no team in the league — usually a typo, or a name
the AI shortened. Fix it in the file and run `record` again. Renamed teams are
recognised on their own.

**The posts are too long for Sleeper**
The tool tells you which ones and by how much — it never silently cuts a post
in half. Trim them by hand, or lower `sleeper_max_chars` in your
`config/editorial.yml` so the AI aims smaller next time.

**ChatGPT describes the file instead of writing the posts**

If it summarises the prompt and asks what you'd like it to do — "generate the
rankings, review the prompt, or use it as the basis for a workflow?" — it has
treated your attachment as a document to discuss rather than a job to do.

Every prompt file opens by telling the assistant it is a ready-to-run
assignment, which prevents this. If you still see it, you have two fixes:

- Regenerate the file (`fantasy-pressbox rankings`) and send it in a **new**
  chat.
- Or just reply `Follow the file.` It will then produce the edition normally.

Pasting the file's contents into the message box, rather than attaching it,
also avoids this.

**The AI made something up**
Report it. That's the one bug this project treats as serious. Check the prompt
file in `output/` and confirm whether the fact was in the JSON block — if it
wasn't, the prompt rules need tightening.

**Something else**
Run `fantasy-pressbox doctor`. It checks each piece and tells you which one is
unhappy. For full error details, put `DEBUG=true` in front of the command (for
example `DEBUG=true fantasy-pressbox recap`); a `DEBUG` line in `.env` does
not do this.

---

## What it costs

**Sleeper data: free.** The API is public and requires no account.

**Trade values: free.** FantasyCalc's values are public.

**Paste-it-yourself: free.** Any ChatGPT or Claude account, including the free
tiers, can take the prompt.

**`--generate`: paid per run.** You are billed by Anthropic or OpenAI for the
tokens used. A weekly edition for a 12-team league sends roughly 15,000–25,000
tokens and gets a few thousand back, which at current prices lands in the
region of a few cents to a few tens of cents per edition, depending on the
model you choose. Check your provider's current pricing, and set a spending
limit in their dashboard if you want a hard ceiling.

---

## For developers

### Working from a clone

```bash
git clone https://github.com/ryrykeith/fantasy-pressbox.git
cd fantasy-pressbox
npm test
npm run setup
```

There is nothing to install: the package has no dependencies. In a clone,
`node src/cli.mjs <command>` is the same program as `fantasy-pressbox
<command>`, and `npm run setup` is the same as `init`.

`setup.mjs` is the questionnaire `init` runs, and it stays for the clone path,
because a clone has no installed command. Started in the repository's own
folder, it asks where the league folder should go and refuses any folder inside
the repository, so a clone stays a clean package. Don't keep a league's `.env`
in the clone; if you have one there, `migrate` it out (see
[Moving a league](#moving-a-league)).

Each season, regenerate the bye-week table before the season starts:

```bash
node scripts/fetch-bye-weeks.mjs <season>
```

It writes `config/bye-weeks.<season>.yml` from the published NFL schedule and
refuses to write a table that isn't 32 teams with one bye each. Review it and
ship it with a release.

### The `fantasy-pressbox/core` entry

New in 0.2.0. `import … from 'fantasy-pressbox/core'` is a browser-safe entry
(no `node:` imports, no AI call, and ESPN only through the import route) for
league files, settings, edition preparation, prompt building and reply checks,
so the same prompts can be built outside the CLI. It is the only path the
package exports; `tests/core-purity.test.mjs` keeps it free of Node APIs.

`replyCards` reads a short edition's reply into the data for image cards: a cover
for rankings, previews and recaps, one for each team, game, trade and side of a
trade, and one for a recap's awards. See
[`docs/plans/image-cards.md`](docs/plans/image-cards.md).

### Design

The design rules live in [`AGENTS.md`](AGENTS.md) and [`docs/`](docs/):

- [`docs/architecture.md`](docs/architecture.md) — the pipeline, why the
  stages are separate, and the package/league-folder split
- [`docs/editorial-model.md`](docs/editorial-model.md) — ranking philosophy,
  voice, awards, receipts
- [`docs/prompt-design.md`](docs/prompt-design.md) — how a prompt is assembled
- [`docs/sleeper-data.md`](docs/sleeper-data.md) — endpoints and data shapes

`npm test` runs the suite in `tests/` with Node's built-in test runner. No test
framework is installed, and none should be.

The short version:

- Zero runtime dependencies, on purpose. The install story for a non-developer
  is the product.
- `fetch → normalize → snapshot → analyze → prompt → generate → validate →
  render`, each in its own module. Sleeper's field names stop at
  `src/sleeper/`.
- No league-specific value is ever hard-coded. Not a team, not a player, not a
  league ID.
- History is append-only. A ranking published in week 2 is never recomputed
  with week 5's information.
- The package is read-only at run time. Every write goes to the league folder.

Adding another fantasy platform means writing a new client and normalizer that
produce the same shapes; nothing downstream should need to change.

## License

MIT. See [LICENSE](LICENSE).

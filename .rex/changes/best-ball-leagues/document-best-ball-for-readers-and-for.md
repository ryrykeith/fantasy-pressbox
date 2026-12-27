---
id: "0441076e-5de8-4f3b-9c75-3a42f5cdd406"
type: "task"
title: "Document best ball for readers and for the website"
slug: "document-best-ball-for-readers-and-for"
description: "READ FIRST. docs/best-ball.md. It is a research note that says nothing is built. By now the parts are.\n\nRULES\n- README: best ball is found from Sleeper and needs no setting; it goes with any format; what each edition does differently, in a few lines; what is not known (how soon Sleeper settles a week, reserve and taxi). ESPN: not detected, because we found no sign it exists there.\n- `init` prints best ball in what it found, and asks nothing new. A league file (src/leagueFile.mjs) and inspectLeague's report carry it, so the website can show it without asking Sleeper. An older league file without it still imports.\n- docs/best-ball.md: say which parts are built. Keep the evidence and the sources.\n- Add a list to docs/best-ball.md headed \"What the website sees\": every new or removed field, code and sentence in what src/core/index.mjs exports. Do not edit the website's repository. Read the whole branch against origin/main for it, not memory. It includes the cards (what `starters` holds, when it, `topScorers`, `margin` and `winnerRosterId` are empty or null, and the reworded note reasons), the league's new fields, the rooting report's codes and marks, and the context's new fields.\n- src/core/index.mjs exports rootingView and renderRootingHtml but not ROOTING_BEST_BALL_NOTE, which a page that draws its own report needs. Export it.\n- CHANGELOG.md, Unreleased: the `doctor` entry says the trade and waiver reports, tank watch, future stock and five-year plan do not fully allow for best ball yet. They do now: correct it. Say once, in one place, which shipped prompts changed, so a league folder with its own copy of one knows to take the new version; the three entries that say it now need not repeat it.\n\nTESTS. init's output, a league file round trip, an old file, inspectLeague.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "README says what changes in a best ball league and what is not known"
  - "A league file and inspectLeague say whether the league is best ball, and an older file still imports"
  - "docs/best-ball.md lists every change the website sees"
  - "npm test passes"
priority: "low"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "8f57b1ad-0f2b-4863-b80d-72df13333642"
  - "bc547602-4322-4eeb-b7d8-713323a2ccf7"
  - "a8eccf2b-8162-4918-b28b-211c08caaa81"
---

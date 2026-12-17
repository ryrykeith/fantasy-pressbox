---
id: "26169bad-dae1-4efb-af5a-fe42984bff35"
type: "change"
title: "Made-up names in shipped examples, and an installed CLI that names itself correctly"
slug: "made-up-names-in-shipped-examples-and"
intent: "Done 2026-10-10 by the operator's review session, outside ndx work.\n\n- Shipped prompt examples, README samples and two code comments used real team and manager names from the operator's league, including a manager's Sleeper handle. They now use one invented cast (88f1eee). tests/fixtures and docs/editorial-model.md still hold the league's real data; they do not ship, but the repository is public.\n- src/welcome.mjs: advice prints the command the way the package was installed: fantasy-pressbox (global), npx fantasy-pressbox (npx, or inside a project with a local copy), or node and a path (a clone, or outside that project). Before this, an installed package printed node <path>/node_modules/fantasy-pressbox/src/cli.mjs.\n- init opens with a scoreboard banner and ends with cd, doctor and the weekly routine for the league's format; a bare run prints the banner and the next step; --help leads with getting started and the weekly routine (753e9de).\n- Verified from a packed tarball installed outside the repository, with the bin on PATH and through npx."
acceptanceCriteria:
  - "No team or manager name from the operator's league appears in any file npm pack ships"
  - "An installed package's help, bare run, init and refusals print fantasy-pressbox or npx fantasy-pressbox, never a node_modules path when the bin is on PATH"
  - "tests/welcome.test.mjs covers each install shape, the banner's alignment and the format-specific routine"
touches:
  - "5987d01a-15f8-47ab-b56c-14fbcf648ceb"
priority: "medium"
source: "operator review session 2026-10-10"
---

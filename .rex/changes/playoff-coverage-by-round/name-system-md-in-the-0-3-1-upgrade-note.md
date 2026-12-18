---
id: "8e12307e-27c4-4c3c-890e-1f409b2fc468"
type: "task"
title: "Name system.md in the 0.3.1 upgrade note"
slug: "name-system-md-in-the-0-3-1-upgrade-note"
description: "Found reviewing the 0.3.1 release commit (2738141). CHANGELOG.md's '## 0.3.1' section has 'Changes for 0.3.0 users' telling anyone whose league folder overrides weekly-recap.md or weekly-preview.md to compare it with the shipped one. prompts/system.md also changed since v0.3.0 (git diff --stat v0.3.0..HEAD -- prompts/ lists system.md, weekly-preview.md, weekly-recap.md): it now holds the 'Written after the fact' section, fenced in <!-- if: writtenAfterTheFact --> ... <!-- end if -->, and the paragraph saying a previousRankings with writtenAfterTheFact is not a receipt. A league folder that overrides system.md builds catch-up editions without those instructions. Edit only that bullet in CHANGELOG.md: name system.md as well, and say an overridden system.md gives past-week editions no instructions against hindsight unless the section (with its if-block markers) is copied in. Keep the 0.3.0 section's style. Change nothing else. Run npm test and commit. Do not push."
acceptanceCriteria:
  - "The 0.3.1 'Changes for 0.3.0 users' names system.md, weekly-recap.md and weekly-preview.md"
  - "It says what an overridden system.md loses for past-week editions"
  - "No other line of CHANGELOG.md changes"
priority: "high"
source: "review"
---

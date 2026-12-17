---
id: "9e08f8b3-5654-4746-85e0-216e7575a998"
type: "change"
title: "Changelog and package metadata for the first publish"
slug: "changelog-and-package-metadata-for-the"
intent: "Before 0.1.0 is published (a version number cannot be reused): add CHANGELOG.md with a 0.1.0 entry, and give package.json repository, homepage, bugs, author and keywords. repository.url must match the GitHub repo, which npm trusted publishing with provenance checks; without the links the npm page does not lead back to GitHub. A single package needs no changesets tooling: a hand-kept changelog plus GitHub Releases."
acceptanceCriteria:
  - "CHANGELOG.md exists with a 0.1.0 entry"
  - "package.json has repository (git+https URL of the GitHub repo), homepage, bugs, author and keywords"
  - "npm test and the pack check pass"
touches:
  - "5987d01a-15f8-47ab-b56c-14fbcf648ceb"
priority: "high"
tags:
  - "publish"
---

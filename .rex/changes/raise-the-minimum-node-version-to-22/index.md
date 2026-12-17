---
id: "aa686c44-a928-476a-a42a-15a33fba4918"
type: "change"
title: "Raise the minimum Node version to 22"
slug: "raise-the-minimum-node-version-to-22"
intent: "engines claimed node >=18, but Node 18 and 20 are end of life, npm test cannot run on either (their test runner does not expand the quoted glob), and CI tests only 22 and 24. Raise engines to >=22 and keep every user-facing minimum in step: setup's MIN_NODE_MAJOR, the doctor check, and the README requirements and install flowchart."
acceptanceCriteria:
  - "package.json engines.node is >=22.0.0"
  - "setup.mjs and the doctor command require Node 22"
  - "README states Node 22 or newer"
  - "npm test and the pack check pass"
touches:
  - "5987d01a-15f8-47ab-b56c-14fbcf648ceb"
priority: "medium"
tags:
  - "ci"
  - "publish"
---

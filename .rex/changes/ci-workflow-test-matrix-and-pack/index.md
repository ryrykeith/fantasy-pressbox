---
id: "266e3d18-de59-44ee-8567-222401eeab2b"
type: "change"
title: "CI workflow: test matrix and pack-contents guard"
slug: "ci-workflow-test-matrix-and-pack"
intent: "Add .github/workflows/ci.yml running on pull requests to main and pushes to main. A \"test\" job runs npm test on Node 20, 22 and 24. A \"pack\" job runs npm pack --dry-run --json and fails if the tarball would contain anything that must never ship: .env files (.env.example allowed), data/, output/, real prospect boards (config/prospects.<digits>.yml), n-dx state (.rex/, .hench/, .sourcevision/), assistant folders (.claude/, .agents/, .codex/), tests/ or scripts/. No npm publish."
acceptanceCriteria:
  - "Workflow triggers on pull_request to main and push to main"
  - "test job runs npm test on Node 20, 22 and 24"
  - "pack job fails when npm pack --dry-run would include a forbidden path and passes on the current file list"
  - "The pack rules live in a small readable maintainer script that is not shipped"
touches:
  - "5987d01a-15f8-47ab-b56c-14fbcf648ceb"
priority: "medium"
tags:
  - "ci"
  - "publish"
---

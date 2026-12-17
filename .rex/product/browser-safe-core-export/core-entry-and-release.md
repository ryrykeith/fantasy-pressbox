---
id: "726d4eea-6cc3-4314-ab26-e30038011712"
type: "capability"
title: "Core entry and release"
slug: "core-entry-and-release"
statement: "The fantasy-pressbox/core entry, a guard that keeps it browser-safe, and the 0.2.0 release."
criteria: [{"id":"c1","text":"The system shall ensure that openLeague called from core (any surface but 'cli') on an ESPN league with ESPN_ROUTE=fetch throws before any client is created or any request made, naming the reason in the same words as refuseCliOnly."},{"id":"c2","text":"The system shall ensure that the CLI's fetch route (fetch, editions, doctor, grade, record) works as before; tests/espn-*.test.mjs pass unchanged."},{"id":"c3","text":"The system shall ensure that A test imports openLeague from src/core/index.mjs with an ESPN fetch-route league file's settings and a fetch that throws, and asserts the refusal and that the fetch was never called."},{"id":"c4","text":"The system shall ensure that no other core export can reach createClient in src/espn/client.mjs for the fetch route; the guard test says so."},{"id":"c5","text":"The system shall ensure that npm test passes."},{"id":"c6","text":"The system shall ensure that import('fantasy-pressbox/core') works from a package installed from the packed tarball."},{"id":"c7","text":"The system shall ensure that the guard test fails when a node: import is added anywhere core reaches."},{"id":"c8","text":"The system shall ensure that the bin still works after npm pack and install."},{"id":"c9","text":"The system shall ensure that CHANGELOG.md notes the exports field and that importing internal files is no longer supported."}]
priority: "high"
---

The fantasy-pressbox/core entry, a guard that keeps it browser-safe, and the 0.2.0 release.

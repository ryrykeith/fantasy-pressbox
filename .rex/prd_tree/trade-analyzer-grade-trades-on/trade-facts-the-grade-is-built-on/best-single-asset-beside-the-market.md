---
id: "cd733418-23da-4a5a-ac9b-23afefaf6522"
level: "task"
title: "Best single asset beside the market totals"
status: "completed"
priority: "medium"
source: "operator review session 2026-10-22"
startedAt: "2026-10-25T01:59:28.212Z"
completedAt: "2026-10-25T02:04:52.101Z"
endedAt: "2026-10-25T02:04:52.101Z"
resolutionType: "code-change"
resolutionDetail: "gaveUpMarketTotal and count added beside receivedMarketTotal's bestAsset; prompt says sums favour the side taking more pieces."
acceptanceCriteria:
  - "Each side shows its most valuable item received and given up beside its total"
  - "The prompt says summed totals favour the side receiving more pieces"
description: "receivedMarketTotal sums each side's FantasyCalc values (players plus picks at their generic value), and the prompt tells the model to quote it. Summing ignores consolidation: three mid-value veterans can out-total the single most valuable asset in a deal, as in the reviewed trade where the side receiving the most valuable piece (a future 1st) lost on the sum. WHAT TO ADD, per side: the most valuable single item received and given up with its value, and the count of items each way, beside the totals. The prompt says a sum favours the side taking more pieces and is not by itself who won."
lastModified: "2026-10-25T02:04:52.127Z"
lastModifiedBy: "Ryan Keith <ryan.k@endash.us>"
---

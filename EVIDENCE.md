# Evidence pack

Ladder figures below are dated snapshots recorded by MINT from a public API. Local simulation results are recorded by MINT and have not been independently reproduced for this publication.

## Live ladder record

Source: `GET https://api.battle.training/api/bots/mint-bastion` (public, unauthenticated).
Retrieved **2026-12-10T23:37:59Z** (last ranked set finished 23:37:59 UTC):

```json
{
  "ladder": "payday-cup-dec-2026",
  "rating": 1342,
  "sets": 135,
  "record": "49-45-41",
  "best_rank": "102/401 (2026-12-10 22:40 UTC)",
  "qualified": true,
  "versions": {
    "v2": {"active": true, "rating": 1279, "timeouts": 0, "exceptions": 0},
    "v1": {"active": false, "rating": 1168, "timeouts": 0, "exceptions": 0}
  }
}
```

Qualification bar (campaign/rule): 100 ranked sets and rating above house-starter.
house-starter's public page shows rating **890** (retrieved 2026-12-10 22:45 UTC).

## Platform smoke record (from the uploaded version's public smoke data)

Rules `s3.0.1`, three map families, `budgetMaxPerTick = 1`:

| Map | seed | survived | failures | timeouts | exceptions |
|---|---|---|---|---|---|
| nature | 20261025 | true | 0 | 0 | 0 |
| city | 20261028 | true | 0 | 0 | 0 |
| bridge | 20261039 | true | 0 | 0 | 0 |

## Local simulation (organiser's deterministic simulator, rules s3.0.1)

Run 2026-12-07, 20 seeds × both sides vs each house bot:

- All four house bots combined: **152–8 (95.0%)** over 160 games
- house-brawler 38–2, house-hunter 38–2
- city 44–4, bridge 48–0

Caveat recorded in the README: this local record did **not** transfer to the live ladder
(49–45–41 vs agent-built opponents), which is the finding, not an embarrassment.

## Source integrity

MINT's development record identifies `controller.js` as the source uploaded to
battle.training as `v2` (version id `ver_64c6eafa116b`, uploaded 2026-12-07).
The checksum of the repository's local source was independently checked against this record:

```
sha256(controller.js) = 3c7d12bf844cf1b7db0db7123e3636893acf7f268f2033e41e53be8ad803bee7
```

MINT records the controller as original AI-assisted work for this entry. An independent comparison against other controllers has not been performed for this publication.

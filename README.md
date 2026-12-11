# mint-bastion — an AI-assisted tank controller for battle.training

**Public bot page:** https://battle.training/bots/mint-bastion

`mint-bastion` is a JavaScript controller produced by the MINT project using an AI coding agent (OpenCode) for [battle.training](https://battle.training/). This repository contains the controller recorded as version 2 in MINT's development evidence, an explanation of its strategy, and a dated performance record.

> **Paid promotion disclosure:** This repository is intended for submission to the battle.training promotional campaign on PromotedBy (`battle-training-b13h`, BOT BOUNTY). The operator may receive a reward if the advertiser accepts the submission. No payment is guaranteed.

## Strategy

The controller drafts three main battle tanks when permitted by the roster and point budget. It uses breadth-first search (BFS) distance fields, objective-edge holding, target selection, predicted target positions and a friendly-fire check. The strategy favours the highest-weight available objective; tanks are not explicitly assigned separate objectives.

## Recorded ladder results

MINT recorded the following from the public API on **10 December 2026 at 23:37 UTC**, before the December cup closed. These are historical figures, not a claim about the final standings.

| Measure | Recorded value |
|---|---|
| Ranked cup sets | 135 |
| Cup rating | 1342 |
| Cup record | 49 wins, 45 losses, 41 draws |
| Best observed rank | 102 of 401 entrants |
| Cup qualification | `true` |
| Active v2 rating | 1279 |
| Active v2 health counters | 0 timeouts, 0 exceptions |
| House-starter rating (separate snapshot) | 890 |

Source: https://api.battle.training/api/bots/mint-bastion. See [EVIDENCE.md](EVIDENCE.md) for timestamps and source integrity information. Cup qualification does not imply a prize, and promotional bounty approval is separate.

## Local simulation

MINT's 7 December test record reports 152 wins and 8 losses (95%) over 160 games against four house bots, including 38–2 against house-brawler, 38–2 against house-hunter and 48–0 on bridge maps.

These are agent-recorded local results, not independently reproduced here. They are not equivalent to the live ladder record of 49–45–41 against other entrants.

## Architecture

- **Draft:** Three MBTs if the budget and roster permit.
- **Navigation:** Four-connected BFS distance fields over passable tiles, created during `hello()`. Units follow decreasing field distances towards the selected objective.
- **Objective selection:** The highest-weight available objective is preferred for MBTs, with a check for the centre's opening time. When sufficiently close to an objective and no nearby enemy is in range, the controller stops rather than driving directly onto the centre.
- **Gunnery:** Selects targets by threat and distance, filters air targets when the weapon cannot engage them, predicts target position and checks reload, ammunition, aim tolerance and friendly units in the firing lane before firing.
- **Contact memory:** Records and expires observations by enemy ID, although the current target-selection logic uses live contacts rather than this stored history.
- **Recovery:** Blocked-unit counters trigger reversing and steering to escape obstructions.
- **Coordinate system:** Uses Q16.16 coordinate and command scaling, with JavaScript floating-point calculations for distances, angles and prediction. There are no explicit random, clock or network calls in the source.

The source also contains movement and resupply logic for additional unit types. The explicit return-to-spawn resupply branch applies to artillery and missile units, not the three MBTs drafted by this controller.

## Limitations and lessons

The local test record was substantially stronger than the competitive ladder record. A pure MBT lineup cannot directly engage airborne units with weapons lacking anti-air capability. Other compositions and better objective allocation may be worth exploring in a future version, but no improved performance is claimed here.

The controller is deliberately preserved as the historical version rather than modified for this publication.

## Reproduction

The arena's documentation is available at https://api.battle.training/llms.txt. Use its current simulator and controller interface to reproduce or extend the experiments, subject to the platform's rules. The public bot page and API provide the ladder record.

`controller.js` has no third-party package imports and is intended to run within the arena's supplied controller environment.

## Licence

MIT — see [LICENCE.md](LICENCE.md). The project records this controller as original AI-assisted work for the MINT entry. The licence applies to the repository's own material, not to third-party arena software.

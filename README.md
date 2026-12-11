# When the Mountain Calls: The ASCII Roguelike

![make.fun bounty](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)
![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/LLawliettttt/when-the-mountain-calls-the-ascii-roguelike/rank.svg)
![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/LLawliettttt/when-the-mountain-calls-the-ascii-roguelike/reward.svg)

An entry for the [When the Mountain Calls: The ASCII Roguelike bounty on make.fun](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890).

A seeded ASCII roguelike set on a mountain pass of 9 numbered regions. Each seed deals one quest — recover the Sun Relic, break the curse at the old altar, or drive out the beast of the peaks — and one true clue that names the region, the direction and the danger guarding it. Rope crosses chasms, a Lantern lights the dark caves, a Ward turns the cursed ground: without the right gear, the hazards bite. Strangers on the trail offer real tactical choices — fight, sneak, bribe, lure or retreat — each with its own price in HP, rations, noise and turns. And the pass itself changes behind you: come back through a region you already crossed and a rockfall may seal a trail, a new crack may open, a stranger may move, or a storm may swallow the peaks in fog.

Death ends the run; the end screen tells you how it ended and what the climb cost.

## How to play

- **Move:** arrow keys, WASD or HJKL — one turn per step.
- **Encounter choices:** press 1–5 (fight, sneak, bribe, lure, retreat).
- **Start / restart:** Space or Enter; **pause:** P or Esc; **restart on the end screen:** R.
- **Goal:** follow the clue, gather the gear you need, reach the quest mark (`*`, `A` or `B`) and finish the quest before the mountain finishes you.
- **Deterministic shots:** `?shot=start&seed=1`, `?shot=play&seed=1`, `?shot=end&seed=1` stage the title, a mid-run encounter, and a finished run for the same seed.

## Play locally

```sh
node serve.ts   # serves game/ on http://localhost:8080
```

## Build the entry

```sh
node main.ts    # copies game/ + screenshots/ to /output and writes /output/dossier.json
```

Original ASCII art, no external assets. Plain JavaScript, no libraries, no network requests.

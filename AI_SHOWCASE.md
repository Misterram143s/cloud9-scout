# AI showcase: how this was actually built

Short, honest version of the workflow, because the bonus prize is for a truthful account, not a
polished one.

## The split of work

- **The entrant** chose the category (VAL/GC tactical scouting), set the rule that no number may come
  from a model, decided the data had to be synthetic rather than a scraped GRID export, reviewed what
  the tool says to a coach, and ran the test suite in PyCharm to check it.
- **An AI agent** wrote the implementation: `src/scout.js`, `index.html`, `scripts/make-sample.mjs`
  and the ten tests, under that direction.
- **PyCharm** is where the project was opened and where the suite was run and read
  (`docs/pycharm-tooling.jpg`: 10 tests, 10 pass, 0 fail, 689.7 ms, in the IDE's terminal on his
  Windows laptop).

## What that means for the result

The interesting part of this project is not the code volume, it is the constraint: every sentence the
tool prints carries its own count, so a coach can check it against the VOD instead of trusting it.
That constraint came from the entrant, and it is the reason the tool has no model in the pipeline at
all - counting is the job, and counting is reproducible.

## What was not used

Junie, JetBrains AI Assistant and JetBrains Air were not part of this build. The IDE was the
environment, not the author. Saying so is cheaper than being asked about it by a judge.

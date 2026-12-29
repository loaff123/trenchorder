# A disputed sequence in a courtyard

The synthetic courtyard contains two cycles. Wall → Floor → Pit → Wall can be broken for 3 in two ways. Fill → Drain → Silt → Fill costs at least 2 to break, since Drain → Silt is fixed. These cycles share no records, so 5 is a lower bound. Base, Pit, Fill, Wall, Floor, Drain, Silt, Seal attains it. Contradicting Floor → Pit and Silt → Fill costs 3 + 2. Switching the first contradiction to Wall → Floor also works. Two choices produce seven full orders. The distinction matters when using the counts.

## Use and assumptions

Historic England's [Archaeological Recording Manual](https://historicengland.org.uk/content/docs/research/historic-england-archaeological-recording-manual-2018/) describes context recording and stratigraphic relationships. Distinguish direct sequence evidence from mere contact. Matrix editing and phasing are supported by [Harris Matrix Composer](https://hmc.archpro.science/). The [stratigraphr vignette](https://cran.csail.mit.edu/web/packages/stratigraphr/vignettes/stratigraphr.html) discusses graphs and diagrams. A narrower question motivates this experiment. Given a disputed subset, which pairwise conclusions survive every best linear completion, and what would it cost to require the opposite?

The integer penalties, strict ordering and demand for this review workflow are design assumptions. No excavation records or third-party artwork are bundled. There is no field validation, competitor speed comparison or claim of archaeological ground truth. Keep raw notes and source identifiers separately. Include intermediate contexts if their fixed paths affect the subset.

## Implementation and correctness

- `core.mjs` checks the job and finds a closed cycle on the fixed subgraph before allocating the search tables. With no such cycle a topological order exists, and any allowed prefix can be completed.
- Let S be the contexts already placed. Append x only if its fixed predecessors are in S. Charge the sum of incoming soft weights from outside S. An observation is charged exactly once if contradicted, when its intended successor arrives. Its cost does not depend on the ordering within S. Precompute subset sums by removing the lowest set bit.
- Forward and backward dynamic programs over prefix sets store minimum cost, multiplicity and one backpointer each. On a strict improvement replace the count, on equality add it. Each complete order is one path. The empty prefix and full suffix have one empty construction each.
- To test a before b, consider every transition adding a while b is absent. Each qualifying order crosses exactly one such transition. The best cost through it equals optimal prefix plus transition plus optimal suffix. All these pieces concatenate legally. Minimise over the transitions and retain one for the example. Only transitions attaining the global cost contribute to the displayed count. Each contributes prefix multiplicity times suffix multiplicity. Opposite counts must sum to the global count. If no transition qualifies, a fixed path from b to a must exist. The browser displays a shortest such path by breadth-first search.
- `formats.mjs` computes violated records and weight sensitivity. For a soft claim with weight w, let Y be the minimum when satisfied and N the minimum when contradicted. Changing only w to v leaves Y unchanged and moves N to N + v − w. The tie is at v = w + Y − N, provided both directions are possible and v is in range. This analysis does not combine simultaneous edits.
- Time is O(n² 2ⁿ) and working space O(n 2ⁿ), plus O(n³) labels in returned examples. The 18-context limit keeps every count at most 18! = 6,402,373,705,728,000, below the safe integer bound. The maximum total penalty is 119,880. Witness choice follows traversal order and can depend on input order.
- The browser and CLI share the solver. CLI verification checks consistency with that implementation. A separate Python program instead enumerates permutations up to nine contexts. The website needs no build step and makes no requests for user data.

## Evaluation

Linux x86-64, AMD EPYC 9V74, versions in [runtime.lock](runtime.lock). Times below are one run and include allocation. They vary by host and runtime. All benchmark data are synthetic.

| Check | Pass condition | Observed |
|---|---|---|
| Independent oracle | ≥400 jobs, no differences in feasibility, minima, counts or invalid examples | 610 jobs including 104 fixed cycles. 6,492 directions, 665 blocked, 6,333 orders checked including global examples. 293 ties across feasible jobs |
| Corruption | Reject modified reports | 12 corruptions detected by Python. CLI also rejected [damaged.json](evidence/damaged.json), which shifts a count between directions while preserving the sum |
| Paired baseline | ≥500 cases, no returned order beats the optimum, all fixed edges respected | 576 cases, 480 positive minima, 516 with multiple best orders |
| Limits | Each stress solve under 5 s and process peak below 384 MiB | 18 contexts and 120 records in 62.09 ms, cost 20,653 with 16 orders. Empty graph at 18 in 143.10 ms, exact 18! count. Peak 102,104 KiB |
| Interface | Four widths, both languages, no console errors, downloads verified | Chromium at 320, 390, 768, 1366 px. Checked refresh, keyboard, touch emulation, forced paths, ties, invalid inputs and maximum size |
| Accessibility | Zero reported violations in 12 scans | WCAG 2.0/2.1 A and AA tags. Incomplete contrast nodes separately checked from computed colours. No physical device or screen reader tests |

[Independent results](evidence/reference.txt) use seed 20261229, ten fixtures and 600 generated jobs. Browser tests additionally check both courtyard weight scenarios by enumeration. [Browser](evidence/browser.txt) and [axe](evidence/axe.txt) logs record the final checks. Review found a two-context keyboard trap and a race with late example loading. Regression tests cover both.

### Cost versus time

Each planner gets the same inputs and a single thread, runs to completion without a time cutoff, and is scored again against every original record. Twenty-four warmups precede 24 trials per size (6, 8, 10, 12) and group (clean, equal loop, sparse, weighted, hard chain, dense). Method order rotates through all six permutations. Seed 1948029619. The heuristics each produce one order. Exact timing includes all conditional examples and counts. Results measure cost quality at completion, with no equal-latency claim.

| Method | Exact cost lower | Equal cost | Largest excess penalty | Median ms | p95 ms |
|---|---:|---:|---:|---:|---:|
| Remove cheapest soft record in first cycle, restore where feasible, topologically sort | 136 | 440 | 44 | 0.01558 | 0.11923 |
| Three insertion sequences, cheapest legal gaps and best improving relocations to convergence | 30 | 546 | 6 | 0.02938 | 0.10886 |
| Exact | — | — | 0 | 0.10708 | 0.82792 |

The exact method improved on both in 23 cases. In the saved joint counterexample it costs 17 against 20 for each heuristic. Both heuristics tied on every clean and equal-loop case and generally cost less CPU time. The dense group alone accounts for 72 of the 136 improvements over cycle cutting. These proportions depend on the generator. [Benchmark results](evidence/benchmark.json) include per-group data, counterexamples, a tie and the stress inputs. Recreate the rest with the seed and script.

## Reproduction

Run the commands in the README from the source root. For browser checks, install Chromium as `chromium` on PATH. QA packages are separate from the app. Playwright uses Apache-2.0, greenlet MIT and PSF terms, pyee MIT, typing_extensions PSF and axe-core MPL-2.0. No dependency code is distributed. Use fresh output paths.

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip
```

The source ZIP includes a SHA-256 manifest. The site ZIP contains only the eight files listed in WEB in release.py. The browser check stages that exact list under /trenchorder/ and compares the downloaded CSV with the CLI. Use `--live` after the screenshots directory argument to check the published version. The test also compares served files except the hidden deployment marker.

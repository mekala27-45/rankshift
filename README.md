# Rankshift

**The new encoder scored higher. Which searches got worse?**

[Open the interactive audit](https://mekala27-45.github.io/rankshift/) · [Inspect the pairs](sample.json) · [Read the evaluator](audit.mjs)

I compared the base and fine-tuned retrieval models from [Hardcase](https://github.com/mekala27-45/hardcase) on the same 300 held-out queries. Mean nDCG@10 rose from **0.6451 to 0.6602**. Looking at each query tells a different part of the story.

| Improved | Unchanged | Declined | Lost at least 0.10 | Lost all previously earned credit |
| ---: | ---: | ---: | ---: | ---: |
| 39 | 240 | 21 | 9 | 1 |

Try query **729**. Its score fell from 1.0000 to 0.6309. Query **452** fell from 0.1772 to zero. The last two columns overlap. These are observed ranking changes. The scores alone cannot explain why a document moved.

## Run it

Use Node.js 22 or later. No package install, API key or database is required.

```sh
node --test
node server.mjs
```

Open http://127.0.0.1:4173 and filter the losses. Change the allowed count to 9 to see the decision flip. Load your own JSON locally or export the entire report. The static dashboard computes in the browser and never sends the file to the server.

### Use in CI

```sh
node cli.mjs sample.json 0.10 8 > report.json
```

This example deliberately exits **1** because nine losses reach the threshold. Exit **0** means within budget. Exit **2** indicates invalid data or arguments. The default allows zero losses of 0.10 or more. Set the policy before reviewing your test data. A passing count says nothing about latency, safety or average quality.

### Score contract

```json
[{"id":"q1","group":"topic-a","base":0.9,"candidate":0.7}]
```

Supply 1 to 10,000 complete pairs with unique string IDs and finite scores in [0,1], higher is better. Group related queries together. An omitted group defaults to the query ID. Use distinct identifiers to prevent accidental grouping. Bare arrays have no independent denominator. Their reports carry `coverage: null`.

The optional local HTTP service accepts `POST /audit` with `Content-Type: application/json` and a body containing `pairs`, optional `threshold` and optional `budget`. The browser and HTTP input limit is 2 MB. The server binds to loopback for local use. GitHub Pages hosts only the static experience.

## Reproduce the benchmark

Download [main-rows.json](https://github.com/mekala27-45/hardcase/blob/eaa2fedac3f36904a49a4830c7957c1aa3ea8284/evidence/evaluation/main-rows.json) and [test-groups.json](https://github.com/mekala27-45/hardcase/blob/eaa2fedac3f36904a49a4830c7957c1aa3ea8284/evidence/evaluation/test-groups.json) into a directory named `evidence`. Run `node extract.mjs evidence > rebuilt.json` and compare with `sample.json`. The extractor checks the inventory and pairs the base_encoder and hard_contrastive nDCG@10 scores. No model retraining or query text is needed.

The mean paired change is **+0.01514**. Resampling 247 groups with replacement gives a 95% percentile interval of **+0.00601 to +0.02584**. Each of 2,000 draws divides the sum of sampled changes by the sampled query count. The generator starts at seed 20261226. This is an independent resampling analysis of the published scores. Its seed and interval differ from the original report. With one group the interval is unavailable. With few groups it can be unstable.

The loss rule counts a decline at the cutoff, allowing eight machine epsilons relative to the threshold. Wins and losses use the raw difference. The interface rounds values for display. The JSON preserves full precision.

## How much traffic would erase the gain?

In the demo, choose **Original mix**, then **First nonpositive mix**. On the
300 held-out pairs, the observed mean change is +0.01514. Moving at most 2%
of query traffic gives a worst mean change of +0.00322. At 3% it is
−0.00130. The continuous break-even point is about 2.664%. The slider
rounds up to the next tenth of a percentage point, 2.7%.

This is a sensitivity analysis. It assumes the observed query frequencies
as a starting point, keeps scores and the mix within each group fixed, and
lets each group receive at most twice its original total share. The budget
is total variation distance, half the sum of absolute share changes. A
transfer of one percentage point counts once. The worst case may use less
than the budget. It cannot introduce unseen queries or estimate how likely
a shift is. The loss-count decision and bootstrap interval remain separate.

The optimizer sorts groups by mean paired change. Transferring mass from
the largest gain to the smallest gives the greatest decrease per unit.
Replacing any less effective transfer with this one until a bound is tight
cannot increase the objective. Continue until no profitable transfer remains.
Sorting costs O(G log G) for G groups. The resulting curve needs O(G) space.

The CLI and HTTP report include the curve in `traffic.moves`. Each segment
records the donor, recipient, mass, cumulative mass and new mean change.
`breakEven` is null if the gain survives and zero if there was no positive
gain to begin with. Browser exports include the chosen scenario. Query IDs
are sorted before resampling so that shuffling a file cannot change the
seeded interval.

```sh
node --test
node --input-type=module -e 'import {audit,stress} from "./audit.mjs"; import fs from "node:fs"; const r=audit(JSON.parse(fs.readFileSync("sample.json"))); console.log(r.traffic.breakEven,stress(r,0.03))'
```

The tests check every feasible integer allocation for several small groups,
reconstruct final shares, and exercise 10,000 groups. Browser tests require
Google Chrome on Actions. Locally, set CHROME to a Chrome executable if it
is outside PATH. The tests skip locally when Chrome is unavailable.

Background reading includes [BEIR](https://arxiv.org/abs/2104.08663) on
retrieval across domains and [group robustness](https://arxiv.org/abs/1911.08731).
The capped traffic experiment uses the published score pairs only.

## Can a missing query change the decision?

Yes. With an allowance of eight losses, the complete benchmark has nine
and returns HOLD. Removing query 729 leaves eight and passes the same rule
on an unchecked array. With the original inventory, all 300 single-query
deletions were rejected before scoring, including that false pass.

```sh
node cli.mjs sample.json 0.10 8 inventory.json
node --test inventory.test.mjs
```

The first command intentionally exits 1. A mismatch exits 2 without a
report. The inventory is a compact copy of the Hardcase test groups linked
above. Freeze groups independently before running either model. Generating
them from surviving scores defeats the check. The check verifies membership
and grouping, not score provenance or label quality.

For browser import or POST /audit, send both fields together. The browser
also accepts a bare array and labels it unchecked. The API accepts the
existing pairs-only request. A supplied inventory must be valid.

```json
{"inventory":[["a","b"],["c"]],"pairs":[
  {"id":"a","group":"fruit","base":1,"candidate":0.8},
  {"id":"b","group":"fruit","base":0,"candidate":0.1},
  {"id":"c","group":"tools","base":1,"candidate":1}
]}
```

Two maps check that every expected group maps to exactly one observed
group and vice versa. This allows label changes and reordered inputs while
rejecting splits and merges in expected linear time. A failed upload
disables export until another file or the sample loads successfully.

## Score raw retrieval runs

Run `node server.mjs`, open the raw results editor, then choose **Score runs**.
The synthetic help-center example has a tie across rank two. For query
`reset`, one ordering gives nDCG@2 of 1.0000, another gives 0.8262. The
expected score is 0.9131. Change the loss threshold to 0.08 with zero
allowed losses. The average-based rule switches to HOLD. The tie-aware
verdict stays at REVIEW because both outcomes remain possible.
The export includes per-query bounds and expected unjudged counts.

The editor accepts whitespace-separated TREC-style text with one judgment
or result per line, 2 MB and 100,000 rows per box. Use nonnegative integer
grades in `query 0 document grade` and one run tag per
`query Q0 document rank score tag` file. Scores sort descending, independent
of the rank column. Use finite decimal scores. Duplicate document IDs within
a query, mixed run tags or a missing judged query reject the comparison.

The calculation uses linear grades and log discounts as in
[trec_eval](https://github.com/usnistgov/trec_eval/blob/main/m_ndcg_cut.c).
Its tie policy follows [scikit-learn](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.ndcg_score.html).
A tied block contributes its mean grade at every included position. Sorting
the block by grade in both directions gives the extremes without enumerating
permutations. The ideal ranking includes every judged document, even those
neither system retrieved. Unjudged documents score zero. A query with no
positive judgments scores zero for both systems. The bounds measure ordering
ambiguity only. Unjudged results may still be relevant.

Freeze your query IDs before running either system. For the example, paste
`[["reset","refund"],["export"]]` into **Frozen query groups**. The report
checks three IDs and samples two groups for bootstrap and traffic analysis.
The query-weighted mean stays fixed. Each group's smallest ID identifies it
in the export. Save the same array as groups.json for the CLI or pass it as
`inventory` in POST /runs.

```sh
node runs.mjs judgments.txt base.run candidate.run 10 0.10 0 groups.json
node --test raw-inventory.test.mjs
```

Without this list, the judgments define the population. Each query forms
its own group and the report shows `coverage: null`. Removing one query
from all three files passed the internal checks in 3 of 3 omission trials.
The frozen list rejected all three. It cannot detect an incomplete list
prepared after filtering or incorrect relationships between queries.
The same test on 300 Hardcase query IDs with synthetic perfect rankings
returned WITHIN BUDGET for all 300 omissions without the list and rejected
all 300 with it. This checks completeness only, not ranking quality.

`node --test retrieval.test.mjs` checks 720 permutations at each of six
cutoffs and a 10,000-way tie. Optional independent check with NumPy and
scikit-learn 1.8.0 installed uses `python3 compare_sklearn.py`. All 800 synthetic
comparisons agreed within 1e-12 across cutoffs 1, 3, 10 and 24.

### When tied results change the verdict

Run `node runs.mjs --example` to reproduce the cutoff example without a
browser. The expected loss is 0.08688. Across tie orders, the loss ranges
from zero to 0.17377. With a threshold of 0.10 and no losses allowed, the
expected score passes but the command returns REVIEW (exit 3). In the
browser, choose **Inspect uncertain query** to see the range. Allow one
loss and the example passes for every tie order.

For your own data, use
`node runs.mjs judgments.txt base.run candidate.run 10 0.10 0`.
The optional arguments are cutoff, loss threshold and allowed count.
POST /runs accepts JSON with three text fields (`qrels`, `baseline`,
`candidate`) and optional numeric `k`, `threshold` and `budget`. The
HTTP request body is limited to 2 MB total. The CLI allows 2 MB per file.

| Raw run decision | Rule | CLI exit |
| --- | --- | --- |
| WITHIN BUDGET | Even the largest possible count fits | 0 |
| HOLD | The guaranteed count exceeds the budget | 1 |
| Invalid input | No report, HTTP 400 for invalid data | 2 |
| REVIEW | Some orders pass and others fail | 3 |

Use the top-level `decision` for automation. `expectedDecision` and
`severe` use mean scores. `tiePolicy` gives the guaranteed and possible
counts, plus each sensitive query and its worst and best score changes.
The bounds allow independent orderings across queries and systems. A
shared deterministic tie-break can narrow them. These are extremes, not
probabilities. Paired scores alone cannot reconstruct ties, so /audit
and cli.mjs retain the original paired rule.

### Distinguish true ties from rounding

Try two candidate scores of `0.30000000000000001` and `.3` at cutoff 1.
If only the first result is relevant, the score is 1. Converting the
tokens to JavaScript numbers before sorting gives a false tie and a
score of 0.5. **Inspect rounding risk** jumps to affected queries even
when the current filter hides them.

Raw scores are decimal text. The comparator uses sign, decimal position
and significant digits. It never expands a power of ten. Equal values
such as `12e-2` and `.1200` still share credit. Each token can have up
to 128 characters and an explicit exponent from -10000 to 10000.
Values that convert to infinity are rejected. Only ordering uses decimal
keys. Discounted gains and aggregate metrics still use floating point.

The exported `collapsedBoundaries` field counts adjacent distinct score
levels per query and run that would coincide in binary64, including
levels below the cutoff. The count alone does not establish a change
in ranking quality. Precision lost before export cannot be recovered.

Run `python3 compare_decimal.py` for a seeded stress check against
[Python Decimal](https://docs.python.org/3/library/decimal.html).
Across 3,000 synthetic pairs of signed adjacent 20-digit coefficients
and equivalent spellings, binary64 disagreed on 2,000 top-one scores.
The decimal comparator agreed on all 3,000. These cases deliberately
concentrate on rounding boundaries.

### Which document should a reviewer judge next?

Run `node runs.mjs --example` or choose **Score runs** in the browser.
For the synthetic query `reset`, the candidate returns an unjudged
document named `blog` in a tie across the cutoff. The observed query
difference is −0.08688. Giving that document grade 3 in both runs
would move the difference to +0.12895.

**Inspect query** links the scenario to the observed scores. To test the
example, enter 3, choose **Add to draft**, then **Score runs** again.
The verdict changes from REVIEW to WITHIN BUDGET. Only enter a real grade
after reviewing the document independently. The scenario is a sensitivity
check. It cannot estimate the probability that a document is relevant.

For each query, the scorer collects unjudged documents that can appear in
the top k. A tied document gets the sum of the available position discounts
divided by the entire tie size. One hypothetical judgment applies to both
systems, including when they rank the same document in different positions.
The assumed grade is the highest observed across all queries, or 1 if all
grades are zero. Inserting this grade at the top of the ideal ranking gives
a shared new denominator. Reusing it avoids a complete rescore per document.

The raw report's `review` field includes the total count and up to 100
query-document pairs ordered by absolute change in the expected score
difference. Explicit zeros are judged. Documents below the cutoff in both
runs are excluded unless a tie reaches the cutoff. The export includes
document IDs, so use synthetic or public identifiers for shared reports.

`node --test review.test.mjs` checks 457 one-document scenarios against full
rescoring, including ties. Another case checks deterministic selection
from 2,001 missing judgments. The original release rule uses observed
judgments only. Multiple hypothetical changes cannot be added together.

## Does the verdict depend on one group?

Set the allowed count to 8 with a loss threshold of 0.10. Open **Leave one
group out** and step through the omitted query IDs. The full sample stays
on HOLD. Removing one group at a time changed that decision in 9 of 247
cases. The mean change stayed positive in every case, from +0.01351 to
+0.01642. A positive average and a stable release decision answer different
questions.

Run `node cli.mjs sample.json 0.10 8 inventory.json` and inspect
`leaveOneOut.cases`. Each hypothetical removal keeps the count budget fixed,
recomputes the query-weighted mean, and subtracts the group's guaranteed and
possible losses. Raw runs retain the tie-aware decision rule. One group
alone leaves no valid comparison, so the diagnostic returns null.

Prefix and suffix sums avoid rescoring the runs or subtracting a large
omitted contribution from a rounded total. Sorting the cases costs
O(G log G) after one pass over the rows for G groups. The export grows
linearly with G. This is a sensitivity check, not permission to exclude a
group or a probability of future failure. Use `node --test influence.test.mjs`
to compare with direct filtering and raw rescoring.

## Could swapping the system labels produce a change this large?

Open **Group swaps** and move the slider to inspect the absolute mean
changes. Each group swaps as a unit. This preserves query weights even
when groups differ in size. The histogram uses square-root bar heights
to keep rare outcomes visible. The export contains the counts.

On the 300-query sample, 58 of 247 groups have a nonzero total change.
18 of 9,999 sampled assignments reached or exceeded the observed absolute
mean change of 0.01514. The corrected two-sided estimate is
(18 + 1) / (9,999 + 1) = **0.0019**. The full verdict stays HOLD at a loss
threshold of 0.10 and a budget of eight. Evidence for a mean difference
does not resolve the nine individual losses.

This test assumes independent groups and exchangeable system labels within
each group under the null. Raw runs use expected scores across ties.
Overlapping groups, a selected test set or repeated model selection can
invalidate the interpretation. A small p-value does not estimate rollout risk.

The algorithm negates whole group totals, skipping zero totals because either
sign gives the same statistic. It enumerates every assignment through 16
active groups. Above that, a Park-Miller generator seeded with 20261226
draws up to 9,999 assignments with a cap of four million sign choices.
For 10,000 active groups this leaves 400 draws and a minimum estimate of
1/401. Treat sampled results as approximate. The comparison allows a
roundoff margin of machine epsilon times (active groups + 1) times the sum
of absolute group totals.

Run `node --test randomization.test.mjs`. With NumPy and SciPy installed,
`python3 compare_swaps.py` reproduced all 72 small exact comparisons using
[SciPy paired permutations](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.permutation_test.html).

### Keep query identities intact

Use UTF-8 for files and requests. The browser upload and both scoring
commands accept at most 2,000,000 bytes per file. HTTP accepts that many
bytes for the whole request. The CLI checks the open file and reads at most
one extra byte to detect growth. An invalid input stops the comparison
before a report can be exported.

A decoder that substitutes U+FFFD for a malformed byte can make different
IDs look identical. In `node --test input.test.mjs`, all 128 malformed
ID pairs matched under replacement decoding. Strict decoding rejected all
128. A correctly encoded U+FFFD remains valid, including when an HTTP chunk
splits a multibyte character. A file repaired by another program before
upload cannot be distinguished from intentionally encoded text.

## Replay a comparison across machines

A score report alone cannot reproduce tie handling or the effect of a new
judgment. Open **Score two search runs from raw results**, score the runs,
then choose **Save replay**. On another machine use **Open replay** or run
the CLI. The file contains raw query IDs, document IDs and judgments.
Keep it private unless the inputs are safe to share.

```sh
node runs.mjs --example-replay > example.json
node runs.mjs --replay example.json
node --test replay.test.mjs
```

The example exits 3 (REVIEW). Its report was byte-identical to
`node runs.mjs --example`. Twelve policy and grouping combinations also
matched direct scoring field for field.

The v1 JSON object requires exactly `format` (`rankshift/runs-v1`), `qrels`,
`baseline`, `candidate`, `k`, `threshold`, `budget` and `groups`. Use an array
of frozen groups or null for judgments-only coverage. The reader recalculates
the evidence, rejects saved verdict fields and checks the policy. The browser
keeps drafts intact if validation fails or an edit arrives during a read.
Score edited drafts before saving a new replay.

The entire encoded replay has a 2 MB limit. Larger comparisons can still
use separate files with the CLI. The file has no authenticity guarantee.
A valid edit can change the result. Reproduce with the same code revision.

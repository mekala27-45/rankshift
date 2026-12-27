# Rankshift

**The new encoder scored higher. Which searches got worse?**

[Open the interactive audit](https://mekala27-45.github.io/rankshift/) · [Inspect the pairs](sample.json) · [Read the evaluator](audit.mjs)

I compared the base and fine-tuned retrieval models from [Hardcase](https://github.com/mekala27-45/hardcase) on the same 300 held-out queries. Mean nDCG@10 rose from **0.6451 to 0.6602**. Looking at each query tells a different part of the story.

| Improved | Unchanged | Declined | Lost at least 0.10 | Lost all previously earned credit |
| ---: | ---: | ---: | ---: | ---: |
| 39 | 240 | 21 | 9 | 1 |

Try query **729**. Its score fell from 1.0000 to 0.6309. Query **452** fell from 0.1772 to zero. The last two columns overlap. These are observed ranking changes. The scores alone cannot explain why a document moved.

## Does one group drive the result?

Open the group selector and remove one topic at a time. The sample mean gain stays positive across all 247 omissions. Without group 221 it falls to +0.01351. Without group 197 it rises to +0.01642. Each leaves 299 queries. The test suite cross-checks every result by filtering the original pairs and recomputing the mean.

The report includes `sensitivity.low`, `sensitivity.high` and `sensitivity.omissions`. A single group yields null because nothing would remain. Prefix and suffix sums compute the range in linear time after grouping. Each retained query receives equal weight. The range describes these particular exclusions, not a confidence interval. It cannot rule out sensitivity to several groups at once. Release decisions always use the full set.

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

Supply 1 to 10,000 complete pairs with unique string IDs and finite scores in [0,1], higher is better. Group related queries together. An omitted group defaults to the query ID. Use distinct identifiers to prevent accidental grouping. Check the full query inventory upstream. A pair absent from both sides cannot be detected from this input alone.

The optional local HTTP service accepts `POST /audit` with `Content-Type: application/json` and a body containing `pairs`, optional `threshold` and optional `budget`. The browser and HTTP input limit is 2 MB. The server binds to loopback for local use. GitHub Pages hosts only the static experience.

## Reproduce the benchmark

Download [main-rows.json](https://github.com/mekala27-45/hardcase/blob/eaa2fedac3f36904a49a4830c7957c1aa3ea8284/evidence/evaluation/main-rows.json) and [test-groups.json](https://github.com/mekala27-45/hardcase/blob/eaa2fedac3f36904a49a4830c7957c1aa3ea8284/evidence/evaluation/test-groups.json) into a directory named `evidence`. Run `node extract.mjs evidence > rebuilt.json` and compare with `sample.json`. The extractor checks the inventory and pairs the base_encoder and hard_contrastive nDCG@10 scores. No model retraining or query text is needed.

The mean paired change is **+0.01514**. Resampling 247 groups with replacement gives a 95% percentile interval of **+0.00601 to +0.02584**. Each of 2,000 draws divides the sum of sampled changes by the sampled query count. The generator starts at seed 20261226. This is an independent resampling analysis of the published scores. Its seed and interval differ from the original report. With one group the interval is unavailable. With few groups it can be unstable.

The loss rule counts a decline at the cutoff, allowing eight machine epsilons relative to the threshold. Wins and losses use the raw difference. The interface rounds values for display. The JSON preserves full precision.

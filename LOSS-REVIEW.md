# Review the largest retrieval losses

[Open the review curve](https://mekala27-45.github.io/rankshift/loss-share.html) or serve the repository with `python -m http.server 4174 --bind 127.0.0.1` and open `/loss-share.html`. The small audit API server only serves its original routes.

For each pair take max(base minus candidate, 0). Sort positive losses in descending order with ID as a stable tie breaker. Divide the first N losses by the total loss across all pairs. No declines produce an empty queue. The main audit and its release decision stay unchanged.

Run `node --test loss-share.test.mjs` to verify all cumulative sums against direct calculations. Across 300 paired scores, 21 declined. Reviewing five covers 46.4% of gross loss. Reviewing nine covers 71.4%. The scores are query weighted and cannot establish how often the affected searches occur.

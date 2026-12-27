"""Optional independent check. Run from the repository root with NumPy and scikit-learn."""
import json
import subprocess

import numpy as np
from sklearn.metrics import ndcg_score

rng = np.random.default_rng(27)
grades = rng.integers(0, 5, (200, 24))
scores = rng.integers(-3, 4, (200, 24))
cutoffs = [1, 3, 10, 24]
qrels = "\n".join(
    f"q{i:03} 0 d{j} {g}" for (i, j), g in np.ndenumerate(grades)
)
run = "\n".join(
    f"q{i:03} Q0 d{j} {j+1} {s} run" for (i, j), s in np.ndenumerate(scores)
)
script = """
import {compareRuns} from './retrieval.mjs'
import fs from 'node:fs'
const [q,r,ks]=JSON.parse(fs.readFileSync(0))
console.log(JSON.stringify(ks.map(k=>compareRuns(q,r,r,k).pairs.map(p=>p.base))))
"""
output = subprocess.check_output(
    ["node", "--input-type=module", "-e", script],
    input=json.dumps([qrels, run, cutoffs]).encode(),
)
actual = json.loads(output)
expected = np.array([
    [ndcg_score([a], [b], k=k) for a, b in zip(grades, scores)] for k in cutoffs
])
np.testing.assert_allclose(actual, expected, rtol=0, atol=1e-12)
print("comparisons", expected.size, "maximum absolute error", abs(expected - actual).max())

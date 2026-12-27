"""Optional SciPy oracle for small, exactly enumerable paired audits."""
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.stats import permutation_test

rng = np.random.default_rng(20261226)
fixtures = []
reference = []
for n in range(2, 11):
    for trial in range(8):
        rows = []
        totals = []
        for group in range(n):
            changes = rng.integers(-8, 9, size=1 + group % 3) / 8
            totals.append(changes.sum())
            for delta in changes:
                rows.append(dict(id=str(len(rows)), group=str(group),
                                 base=max(0, -delta), candidate=max(0, delta)))
        fixtures.append(rows)
        result = permutation_test(
            (np.array(totals),), lambda x, axis: np.abs(x.sum(axis=axis)),
            permutation_type="samples", alternative="greater", n_resamples=np.inf,
        )
        reference.append(result.pvalue)

script = """
import {readFileSync} from 'node:fs'
import {audit} from './audit.mjs'
const cases=JSON.parse(readFileSync(0,'utf8'))
console.log(JSON.stringify(cases.map(rows=>audit(rows).randomization.p)))
"""
actual = json.loads(subprocess.check_output(
    ["node", "--input-type=module", "-e", script], input=json.dumps(fixtures),
    text=True, cwd=Path(__file__).parent,
))
np.testing.assert_array_equal(actual, reference)
print(f"{len(actual)} exact comparisons matched SciPy")

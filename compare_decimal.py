"""Check raw ordering at rank one with an independent decimal oracle."""
import json
import random
import subprocess
from decimal import Decimal

rng = random.Random(20261226)
pairs = []
for _ in range(500):
    a = rng.randrange(10**19, 10**20)
    power = rng.randint(-500, 100)
    for sign in ("", "-"):
        first = f"{sign}{a}e{power}"
        second = f"{sign}{a + 1}e{power}"
        same = f"{sign}{a}0e{power - 1}"
        pairs.extend([(first, second), (second, first), (first, same)])


def score(a, b):
    return 1 if a > b else 0 if a < b else 0.5


expected = [score(Decimal(a), Decimal(b)) for a, b in pairs]
rounded = [score(float(a), float(b)) for a, b in pairs]
script = """
import {compareRuns} from './retrieval.mjs'
import fs from 'node:fs'
const pairs=JSON.parse(fs.readFileSync(0))
const qrels=pairs.map((_,i)=>i+' 0 hit 1').join('\\n')
const run=pairs.map(([a,b],i)=>i+' Q0 hit 1 '+a+' r\\n'+i+' Q0 miss 2 '+b+' r').join('\\n')
console.log(JSON.stringify(compareRuns(qrels,run,run,1).pairs.map(p=>[+p.id,p.base])))
"""
result = subprocess.check_output(
    ["node", "--input-type=module", "-e", script], input=json.dumps(pairs).encode()
)
observed = dict(json.loads(result))
assert len(observed) == len(expected)
assert all(observed[i] == target for i, target in enumerate(expected))
print(len(expected), "cases; binary64 mismatches", sum(
    x != y for x, y in zip(expected, rounded)
), "decimal mismatches 0")

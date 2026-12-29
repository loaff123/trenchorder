"""Check small TrenchOrder results by enumerating complete linear orders."""
from copy import deepcopy
from itertools import permutations
import json
from pathlib import Path
from random import Random
import subprocess

SEED = 20261229


def _enumerate(job):
    ids = job['ids']
    if len(ids) > 9:
        raise ValueError('Use at most nine contexts for exhaustive checks')
    required = [(a, b) for a, b, w in job['claims'] if w == 0]
    soft = [(a, b, w) for a, b, w in job['claims'] if w]
    pairs = list(permutations(ids, 2))
    minima = {pair: None for pair in pairs}
    counts = dict.fromkeys(pairs, 0)
    optimum, total = None, 0
    for order in permutations(ids):
        pos = {x: i for i, x in enumerate(order)}
        if any(pos[a] > pos[b] for a, b in required):
            continue
        cost = sum(w for a, b, w in soft if pos[a] > pos[b])
        if optimum is None or cost < optimum:
            optimum, total = cost, 1
        elif cost == optimum:
            total += 1
        # Count the orders tied at each conditional minimum. Only retain
        # those counts if that minimum equals the global optimum.
        for i, a in enumerate(order):
            for b in order[i + 1:]:
                key = a, b
                if minima[key] is None or cost < minima[key]:
                    minima[key], counts[key] = cost, 1
                elif cost == minima[key]:
                    counts[key] += 1
    return optimum, total, [(a, b, minima[a, b], counts[a, b] if
                             minima[a, b] == optimum else 0) for a, b in pairs]


def _witness(job, record, cost, count, pair=None):
    assert type(record['count']) is int and record['count'] == count
    order = record['order']
    if cost is None:
        assert record['cost'] is None and order is None
        return
    assert type(record['cost']) is int and record['cost'] == cost
    assert isinstance(order, list) and sorted(order) == sorted(job['ids'])
    if pair is not None:
        assert order.index(pair[0]) < order.index(pair[1])
    paid = 0
    for earlier, later, penalty in job['claims']:
        if order.index(later) < order.index(earlier):
            assert penalty > 0
            paid += penalty
    assert paid == cost


def check(result):
    """Verify a successful solve(job) against all permutations of its input."""
    job = result['job']
    cost, count, pairs = _enumerate(job)
    assert cost is not None
    _witness(job, result, cost, count)
    for row, (a, b, conditional, supported) in zip(result['pairs'], pairs, strict=True):
        assert (row['a'], row['b']) == (a, b)
        _witness(job, row, conditional, supported, (a, b))
    return True


def _refusal(job, message):
    assert _enumerate(job)[0] is None
    prefix, *cycle = message.split()
    assert prefix == 'cycle' and len(cycle) >= 3 and cycle[0] == cycle[-1]
    for a, b in zip(cycle, cycle[1:]):
        assert [a, b, 0] in job['claims']


def _fixtures():
    def case(ids, *claims):
        return dict(ids=list(ids), claims=[list(c) for c in claims])

    return [
        case('AB', ('A', 'B', 5)),
        case('ABC', ('A', 'B', 0), ('B', 'C', 0), ('C', 'A', 999)),
        case('ABC', ('A', 'B', 3), ('B', 'C', 3), ('C', 'A', 3)),
        case('BDCA', ('A', 'B', 2), ('B', 'A', 2)),
        case('ABCD', ('A', 'B', 3), ('B', 'C', 2), ('C', 'A', 5),
             ('B', 'D', 2), ('D', 'A', 5)),
        case('ABCDEFG'),
        case(['102', '12', '2'], ('12', '2', 0), ('2', '102', 1)),
        case('ABC', ('A', 'B', 0), ('B', 'A', 0)),
        case('CABDE', ('A', 'B', 0), ('B', 'C', 0), ('C', 'A', 0),
             ('D', 'A', 5), ('D', 'E', 0)),
        case('ABCDEF', ('A', 'B', 0), ('B', 'C', 0), ('C', 'D', 0),
             ('D', 'E', 0), ('E', 'F', 0), ('F', 'A', 0)),
    ]


def _seeded():
    rng = Random(SEED)
    for i in range(600):
        ids = rng.sample(list('ABCDEFG'), 2 + i % 5)
        claims = []
        density = (0.12, 0.35, 0.6, 0.9)[i % 4]
        for a, b in permutations(ids, 2):
            if rng.random() < density:
                w = rng.choice([0, 0, 1, 1, 2, 3, 9, 999])
                claims.append([a, b, w])
        rng.shuffle(claims)
        yield dict(ids=ids, claims=claims)


def _corruptions(answers):
    # The first case has one soft claim. Reversing it is possible but costs 5.
    changes = [
        (0, None, 'count', 2), (0, None, 'cost', 1),
        (0, None, 'order', ['A', 'A']), (0, None, 'order', ['B', 'A']),
        (0, 1, 'count', 1), (0, 1, 'cost', 4),
        (0, 1, 'order', ['A', 'B']), (0, 0, 'b', 'A'),
        (1, 4, 'cost', 0), (1, 4, 'order', ['C', 'A', 'B']),
        (2, None, 'count', 1),
    ]
    for i, row, key, value in changes:
        bad = deepcopy(answers[i])
        target = bad if row is None else bad['pairs'][row]
        target[key] = value
        try:
            check(bad)
        except AssertionError:
            continue
        raise AssertionError('Corruption escaped detection')
    try:
        _refusal(_fixtures()[7], 'cycle A C A')
    except AssertionError:
        return len(changes) + 1
    raise AssertionError('Invalid mandatory cycle accepted')


def main():
    if not __debug__:
        raise RuntimeError('Enable Python assertions')
    jobs = _fixtures() + list(_seeded())
    code = """
      import {solve} from './core.mjs'
      import {readFileSync} from 'node:fs'
      const jobs = JSON.parse(readFileSync(0, 'utf8'))
      console.log(JSON.stringify(jobs.map(job => {
        try { return solve(job) }
        catch (err) { return {error: err.message} }
      })))
    """
    answers = json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', code], cwd=Path(__file__).resolve().parent,
        input=json.dumps(jobs), text=True))
    cycles = ties = directions = impossible = witnesses = 0
    for job, ans in zip(jobs, answers, strict=True):
        if 'error' in ans:
            _refusal(job, ans['error'])
            cycles += 1
        else:
            assert ans['job'] == job
            check(ans)
            ties += ans['count'] > 1
            directions += len(ans['pairs'])
            impossible += sum(row['cost'] is None for row in ans['pairs'])
            witnesses += 1 + sum(row['order'] is not None for row in ans['pairs'])
    caught = _corruptions(answers)
    print(f'PASS seed {SEED}, {len(jobs)} jobs, {cycles} mandatory cycles, {ties} tied optima, '
          f'{directions} orientations, {impossible} impossible, {witnesses} witnesses, '
          f'{caught} corruptions caught')


if __name__ == '__main__':
    main()

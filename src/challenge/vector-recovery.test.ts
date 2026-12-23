import fixture from '../../python/fixtures/recovery.json';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENTRY_MAX, ENTRY_MIN } from '../crypto/types';
import {
  CHALLENGE_DIMENSION,
  CHALLENGE_DLOG_BOUND,
  CHALLENGE_PUBLIC_LIMIT,
  CHALLENGE_QUERY_LIMIT,
  CHALLENGE_RESULT_ENCODING,
  answerMatchesIssuedKeys,
  buildRecoveryInstance,
  coordinateFromByte,
  createFunctionKeyRecoveryChallenge,
  decodeSignedCoordinates,
  encodeSignedCoordinates,
  evaluateRecovery,
  exactVector,
  explainRecovery,
  uniformCoordinate,
  webEntropy,
  type ChallengeEntropy,
} from './vector-recovery';

function fixtureEntropy(): ChallengeEntropy {
  const coordinates = [...fixture.hidden];
  const scalars = fixture.entropy_scalars.map(BigInt);
  return {
    coordinate() {
      const value = coordinates.shift();
      if (value === undefined) throw new Error('fixture coordinates exhausted');
      return value;
    },
    nextScalar() {
      const value = scalars.shift();
      if (value === undefined) throw new Error('fixture scalars exhausted');
      return value;
    },
  };
}

const hex = (value: Uint8Array): string => Array.from(
  value,
  (byte) => byte.toString(16).padStart(2, '0'),
).join('');

describe('Function Key vector-recovery Challenge contract', () => {
  it('pins the dimension, ranges and call limits', () => {
    expect(CHALLENGE_DIMENSION).toBe(4);
    expect(CHALLENGE_QUERY_LIMIT).toBe(4);
    expect(CHALLENGE_PUBLIC_LIMIT).toBe(1);
    expect(CHALLENGE_DLOG_BOUND).toBe(324n);
    expect([ENTRY_MIN, ENTRY_MAX]).toEqual([-9, 9]);
  });

  it('independently reproduces every shared inner-product fixture through IPFE', () => {
    const instance = buildRecoveryInstance(fixtureEntropy());
    expect(instance.hidden).toEqual(fixture.hidden);
    for (const testCase of fixture.cases) expect(instance.request(testCase.y)).toBe(testCase.value);
    expect(hex(encodeSignedCoordinates(instance.hidden))).toBe(fixture.encoded);
  });

  it('accepts the basis-key recovery and rejects a no-query fixed control', async () => {
    const winning = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    const values: number[] = [];
    for (let index = 0; index < CHALLENGE_DIMENSION; index += 1) {
      const basis = Array.from({ length: CHALLENGE_DIMENSION }, (_, column) => column === index ? 1 : 0);
      values.push(await winning.oracles.request(basis) as number);
    }
    await expect(winning.finish(winning.parseResult(encodeSignedCoordinates(values))))
      .resolves.toMatchObject({
        won: true,
        record: {
          requests: 4,
          coordinates_in_range: true,
          exact_vector: true,
          consistent_with_issued_keys: true,
        },
      });

    const control = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(control.finish(control.parseResult(new Uint8Array(4))))
      .resolves.toMatchObject({ won: false });
  });

  it('checks each win condition fail closed', () => {
    const exact = fixture.hidden;
    const issued = fixture.cases.slice(0, 4).map(({ y, value }) => ({ y, value }));
    expect(exactVector(exact, fixture.hidden)).toBe(true);
    expect(exactVector([-7, 3, 0, 9], fixture.hidden)).toBe(false);
    expect(answerMatchesIssuedKeys(exact, issued)).toBe(true);
    expect(answerMatchesIssuedKeys([-7, 3, 0, 9], issued)).toBe(false);
    expect(decodeSignedCoordinates(Uint8Array.from([0xf8, 3, 0, 9]))).toEqual(fixture.hidden);
    expect(decodeSignedCoordinates(Uint8Array.from([0xf7, 3, 0, 9]))[0]).toBe(ENTRY_MIN);
    expect(decodeSignedCoordinates(Uint8Array.from([0xf6, 3, 0, 9]))[0]).toBeLessThan(ENTRY_MIN);

    expect(evaluateRecovery(exact, fixture.hidden, issued)).toEqual({
      inRange: true,
      exact: true,
      consistent: true,
      won: true,
    });
    expect(evaluateRecovery([-10, 3, 0, 9], [-10, 3, 0, 9], [])).toMatchObject({
      inRange: false,
      exact: true,
      consistent: true,
      won: false,
    });
    expect(evaluateRecovery([10, 3, 0, 9], [10, 3, 0, 9], [])).toMatchObject({
      inRange: false,
      exact: true,
      consistent: true,
      won: false,
    });
    expect(evaluateRecovery(exact, [-7, 3, 0, 9], issued)).toMatchObject({
      inRange: true,
      exact: false,
      consistent: true,
      won: false,
    });
    expect(evaluateRecovery(exact, fixture.hidden, [{ y: [1, 0, 0, 0], value: -7 }]))
      .toMatchObject({ inRange: true, exact: true, consistent: false, won: false });
  });

  it('keeps request answers on the real bounded IPFE path', () => {
    const source = readFileSync(new URL('./vector-recovery.ts', import.meta.url), 'utf8');
    expect(source).toContain('decrypt(ciphertext, keyDer(keys.msk, y.map(BigInt)), CHALLENGE_DLOG_BOUND)');
    expect(source).toContain("if (!result.dlog.found) throw new Error('The bounded IPFE decryption did not recover its promised result.');");
    expect(source).not.toMatch(/const value = dot\(hidden, y\)/);
  });

  it('charges invalid and duplicate requests before validation and enforces both budgets', async () => {
    const duplicate = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    expect(await duplicate.oracles.request([1, 0, 0, 0])).toBe(-8);
    expect(await duplicate.oracles.request([1, 0, 0, 0])).toBe(-8);

    const invalid = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(invalid.oracles.request([1, 0, 0])).rejects.toThrow(/exactly 4/);
    await expect(invalid.oracles.request([1, 0, 0, 0])).rejects.toThrow(/ended/);

    const nonInteger = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(nonInteger.oracles.request([1, 0.5, 0, 0])).rejects.toThrow(/must be an integer/);
    const outside = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(outside.oracles.request([1, 10, 0, 0])).rejects.toThrow(/-9 through 9/);
    const below = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(below.oracles.request([1, -10, 0, 0])).rejects.toThrow(/-9 through 9/);

    const over = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    for (let call = 0; call < CHALLENGE_QUERY_LIMIT; call += 1) {
      await over.oracles.request([1, 0, 0, 0]);
    }
    await expect(over.oracles.request([1, 0, 0, 0])).rejects.toThrow(/Over budget.*4 oracle calls/s);

    const publicGame = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await publicGame.oracles.info(undefined);
    await expect(publicGame.oracles.info(null)).rejects.toThrow(/at most 1/);
  });

  it('rejects malformed results, info arguments and invalid entropy', async () => {
    const wrongArgument = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(wrongArgument.oracles.info([0])).rejects.toThrow(/no argument/);

    const game = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    expect(() => game.parseResult(new Uint8Array(3))).toThrow(/exactly 4 bytes/);
    expect(() => game.parseResult([248, 3, 0, 9])).toThrow(/must return bytes/);

    expect(() => buildRecoveryInstance({
      coordinate: () => 10,
      nextScalar: () => 1n,
    })).toThrow(/outside the documented range/);
    expect(() => buildRecoveryInstance({
      coordinate: () => -10,
      nextScalar: () => 1n,
    })).toThrow(/outside the documented range/);
  });

  it('info discloses only the public contract', async () => {
    const game = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    expect(await game.oracles.info([])).toEqual({
      n: 4,
      coordinate_min: -9,
      coordinate_max: 9,
      query_limit: 4,
      result_encoding: CHALLENGE_RESULT_ENCODING,
    });
    expect(CHALLENGE_RESULT_ENCODING).toBe(
      'n bytes, one per coordinate in order; a negative coordinate c is the byte c + 256 (c & 0xFF)',
    );
  });

  it('draws every coordinate uniformly from -9 through 9 by rejection sampling', () => {
    expect(coordinateFromByte(0)).toBe(-9);
    expect(coordinateFromByte(9)).toBe(0);
    expect(coordinateFromByte(18)).toBe(9);
    expect(coordinateFromByte(19)).toBe(-9);
    expect(coordinateFromByte(246)).toBe(9);
    for (const byte of [247, 250, 255]) expect(coordinateFromByte(byte)).toBeNull();
    const counts = new Map<number, number>();
    for (let byte = 0; byte < 256; byte += 1) {
      const value = coordinateFromByte(byte);
      if (value !== null) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    expect([...counts.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 19 }, (_, index) => index - 9),
    );
    expect(new Set(counts.values())).toEqual(new Set([13]));
  });

  it('makes every live game fresh: new coordinates and new scalars from crypto randomness', () => {
    const vectors = new Set<string>();
    for (let game = 0; game < 12; game += 1) {
      const instance = buildRecoveryInstance();
      for (const value of instance.hidden) {
        expect(Number.isInteger(value) && value >= ENTRY_MIN && value <= ENTRY_MAX).toBe(true);
      }
      vectors.add(instance.hidden.join(','));
    }
    // Two given games share a vector with probability 19^-4. Among 12 games there are 66
    // pairs, so even one repeat has probability below 66 / 19^4 (about 0.0005); this check
    // needs three repeats to fail.
    expect(vectors.size).toBeGreaterThanOrEqual(10);
    const coordinates = Array.from({ length: 400 }, () => uniformCoordinate());
    expect(new Set(coordinates).size).toBeGreaterThanOrEqual(15);
    const fresh = Array.from({ length: 400 }, () => webEntropy.coordinate());
    expect(new Set(fresh).size).toBeGreaterThanOrEqual(15);
    const scalars = new Set(Array.from({ length: 8 }, () => webEntropy.nextScalar()));
    expect(scalars.size).toBe(8);
    for (const scalar of scalars) expect(scalar).toBeGreaterThan(2n ** 256n);
  });

  it('explains each failed condition in plain words', () => {
    expect(explainRecovery({ inRange: true, exact: true, consistent: true, won: true }, 3)).toEqual({
      title: 'Encrypted vector recovered',
      detail: 'All four coordinates match this game\'s encrypted vector and every answer that request() gave. The program used 3 of 4 requests.',
    });
    expect(explainRecovery({ inRange: false, exact: false, consistent: false, won: false }, 0)).toEqual({
      title: 'Vector recovery rejected',
      detail: 'Every returned byte must stand for a coordinate from -9 through 9 (the bytes 0 to 9 and 247 to 255).',
    });
    expect(explainRecovery({ inRange: true, exact: false, consistent: false, won: false }, 4).detail)
      .toBe('The four returned coordinates are not this game\'s encrypted vector.');
    expect(explainRecovery({ inRange: true, exact: true, consistent: false, won: false }, 4).detail)
      .toBe('The returned vector does not agree with at least one answer that request() gave.');
  });

  it('a control with the same key four times loses, and its game says why', async () => {
    const game = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    const values: number[] = [];
    for (let call = 0; call < CHALLENGE_QUERY_LIMIT; call += 1) {
      values.push(await game.oracles.request([1, 0, 0, 0]) as number);
    }
    expect(values).toEqual([-8, -8, -8, -8]);
    const outcome = await game.finish(game.parseResult(encodeSignedCoordinates(values)));
    expect(outcome).toMatchObject({
      won: false,
      title: 'Vector recovery rejected',
      detail: 'The four returned coordinates are not this game\'s encrypted vector.',
      record: { requests: 4, coordinates_in_range: true, exact_vector: false, consistent_with_issued_keys: true },
    });

    const outside = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    await expect(outside.finish(outside.parseResult(Uint8Array.from([127, 127, 127, 127]))))
      .resolves.toMatchObject({ won: false, record: { coordinates_in_range: false } });
  });

  it('ends the game after a caught error, so a later answer is never judged', async () => {
    const game = createFunctionKeyRecoveryChallenge(fixtureEntropy());
    for (let call = 0; call < CHALLENGE_QUERY_LIMIT; call += 1) {
      await game.oracles.request([0, 0, 0, 0]);
    }
    await expect(game.oracles.request([1, 0, 0, 0])).rejects.toThrow(/Over budget/);
    await expect(game.finish(game.parseResult(encodeSignedCoordinates(fixture.hidden))))
      .rejects.toThrow(/ended/);
  });
});

/**
 * Student Challenge: recover a bounded IPFE plaintext from four authorized
 * inner products. Each query is answered through the lab's ABDP15
 * Setup/Encrypt/KeyDer/Decrypt implementation, including its bounded discrete
 * logarithm, rather than by returning the retained plaintext directly.
 */
import {
  createBudgetedGame,
  readBytes,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { decrypt, encrypt, keyDer, setup, type ScalarSource } from '../crypto/ipfe';
import { ENTRY_MAX, ENTRY_MIN } from '../crypto/types';

export const CHALLENGE_DIMENSION = 4;
export const CHALLENGE_QUERY_LIMIT = 4;
export const CHALLENGE_PUBLIC_LIMIT = 1;
export const CHALLENGE_DLOG_BOUND = BigInt(CHALLENGE_DIMENSION * ENTRY_MAX * ENTRY_MAX);
/** The text info() shows for result_encoding; the Python kit returns the same text. */
export const CHALLENGE_RESULT_ENCODING =
  'n bytes, one per coordinate in order; a negative coordinate c is the byte c + 256 (c & 0xFF)';

export interface ChallengeEntropy extends ScalarSource {
  coordinate(): number;
}

export interface RecoveryInfo {
  readonly n: number;
  readonly coordinate_min: number;
  readonly coordinate_max: number;
  readonly query_limit: number;
  readonly result_encoding: string;
}

export interface RecoveryInstance {
  readonly hidden: readonly number[];
  readonly info: RecoveryInfo;
  readonly request: (raw: unknown) => number;
  readonly issued: readonly { readonly y: readonly number[]; readonly value: number }[];
}

/** Map one random byte to a coordinate, or null when the byte must be drawn again.
 * Only the first 19 * 13 = 247 byte values are used, so every coordinate from
 * -9 through 9 is equally likely (rejection sampling, no modulo bias). */
export function coordinateFromByte(byte: number): number | null {
  const width = ENTRY_MAX - ENTRY_MIN + 1;
  const ceiling = Math.floor(256 / width) * width;
  return byte < ceiling ? ENTRY_MIN + byte % width : null;
}

export function uniformCoordinate(): number {
  for (;;) {
    const coordinate = coordinateFromByte(crypto.getRandomValues(new Uint8Array(1))[0]!);
    if (coordinate !== null) return coordinate;
  }
}

export function randomScalar(): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(64));
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

/** The live games' entropy: crypto.getRandomValues for every coordinate and scalar. */
export const webEntropy: ChallengeEntropy = {
  coordinate: uniformCoordinate,
  nextScalar: randomScalar,
};

function parseVector(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length !== CHALLENGE_DIMENSION) {
    throw new TypeError(`oracle.request(y) needs a list of exactly ${CHALLENGE_DIMENSION} integers.`);
  }
  return raw.map((entry, index) => {
    if (typeof entry !== 'number' || !Number.isInteger(entry)) {
      throw new TypeError(`oracle.request(y): coordinate ${index} must be an integer.`);
    }
    if (entry < ENTRY_MIN || entry > ENTRY_MAX) {
      throw new RangeError(
        `oracle.request(y): coordinate ${index} must be from ${ENTRY_MIN} through ${ENTRY_MAX}.`,
      );
    }
    return entry;
  });
}

export function decodeSignedCoordinates(bytes: Uint8Array): number[] {
  return Array.from(bytes, (byte) => byte < 0x80 ? byte : byte - 0x100);
}

export function encodeSignedCoordinates(values: readonly number[]): Uint8Array {
  return Uint8Array.from(values, (value) => value & 0xff);
}

export function exactVector(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function dot(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length) throw new RangeError('Inner-product vectors must have equal length.');
  return left.reduce((sum, value, index) => sum + value * right[index]!, 0);
}

export function answerMatchesIssuedKeys(
  answer: readonly number[],
  issued: readonly { readonly y: readonly number[]; readonly value: number }[],
): boolean {
  return issued.every(({ y, value }) => dot(answer, y) === value);
}

export interface RecoveryEvaluation {
  readonly inRange: boolean;
  readonly exact: boolean;
  readonly consistent: boolean;
  readonly won: boolean;
}

/** The title and the plain-words reason that the student sees after a game. */
export function explainRecovery(
  evaluation: RecoveryEvaluation,
  requestsUsed: number,
): { readonly title: string; readonly detail: string } {
  if (evaluation.won) {
    return {
      title: 'Encrypted vector recovered',
      detail: `All four coordinates match this game's encrypted vector and every answer that request() gave. The program used ${requestsUsed} of ${CHALLENGE_QUERY_LIMIT} requests.`,
    };
  }
  return {
    title: 'Vector recovery rejected',
    detail: !evaluation.inRange
      ? `Every returned byte must stand for a coordinate from ${ENTRY_MIN} through ${ENTRY_MAX} (the bytes 0 to 9 and 247 to 255).`
      : !evaluation.exact
        ? 'The four returned coordinates are not this game\'s encrypted vector.'
        : 'The returned vector does not agree with at least one answer that request() gave.',
  };
}

/** Keep every acceptance condition explicit so each one has an isolated
 * Tier-A mutation owner. Synthetic unit transcripts can make consistency
 * independent of equality even though an honest oracle normally cannot. */
export function evaluateRecovery(
  recovered: readonly number[],
  hidden: readonly number[],
  issued: readonly { readonly y: readonly number[]; readonly value: number }[],
): RecoveryEvaluation {
  const inRange = recovered.every((value) => value >= ENTRY_MIN && value <= ENTRY_MAX);
  const exact = exactVector(recovered, hidden);
  const consistent = answerMatchesIssuedKeys(recovered, issued);
  return { inRange, exact, consistent, won: inRange && exact && consistent };
}

/** Build one fresh encrypted vector and its functional-key oracle. */
export function buildRecoveryInstance(entropy: ChallengeEntropy = webEntropy): RecoveryInstance {
  const hidden = Array.from({ length: CHALLENGE_DIMENSION }, () => entropy.coordinate());
  if (hidden.some((value) => !Number.isInteger(value) || value < ENTRY_MIN || value > ENTRY_MAX)) {
    throw new Error('Challenge entropy returned a coordinate outside the documented range.');
  }
  const keys = setup(CHALLENGE_DIMENSION, entropy);
  const ciphertext = encrypt(keys.mpk, hidden.map(BigInt), entropy);
  const issued: { y: number[]; value: number }[] = [];

  return {
    hidden,
    info: {
      n: CHALLENGE_DIMENSION,
      coordinate_min: ENTRY_MIN,
      coordinate_max: ENTRY_MAX,
      query_limit: CHALLENGE_QUERY_LIMIT,
      result_encoding: CHALLENGE_RESULT_ENCODING,
    },
    request(raw: unknown): number {
      const y = parseVector(raw);
      const result = decrypt(ciphertext, keyDer(keys.msk, y.map(BigInt)), CHALLENGE_DLOG_BOUND);
      if (!result.dlog.found) throw new Error('The bounded IPFE decryption did not recover its promised result.');
      const value = Number(result.dlog.value);
      issued.push({ y, value });
      return value;
    },
    issued,
  };
}

export function createFunctionKeyRecoveryChallenge(
  entropy: ChallengeEntropy = webEntropy,
): StudentGame<Uint8Array> {
  const instance = buildRecoveryInstance(entropy);
  return createBudgetedGame<Uint8Array>({
    budget: CHALLENGE_QUERY_LIMIT,
    publicLimit: CHALLENGE_PUBLIC_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const noArgument = argument === null
            || argument === undefined
            || (Array.isArray(argument) && argument.length === 0);
          if (!noArgument) throw new TypeError('Call oracle.info() with no argument.');
          return instance.info as unknown as WireValue;
        },
      },
      request: {
        counted: true,
        run: (argument: unknown) => instance.request(argument),
      },
    },
    parseResult(raw: unknown): Uint8Array {
      if (!(raw instanceof Uint8Array)) {
        throw new TypeError('recover(oracle) must return bytes: exactly four bytes, one per coordinate.');
      }
      return readBytes(raw, 'recover(oracle) result', { exact: CHALLENGE_DIMENSION });
    },
    judge(answer, log): KitJudgement {
      const recovered = decodeSignedCoordinates(answer);
      const evaluation = evaluateRecovery(recovered, instance.hidden, instance.issued);
      const { inRange, exact, consistent, won } = evaluation;
      return {
        won,
        ...explainRecovery(evaluation, instance.issued.length),
        record: {
          dimension: CHALLENGE_DIMENSION,
          requests: instance.issued.length,
          request_limit: CHALLENGE_QUERY_LIMIT,
          coordinates_in_range: inRange,
          exact_vector: exact,
          consistent_with_issued_keys: consistent,
          logged_requests: log.filter((entry) => entry.method === 'request').length,
        },
      };
    },
  });
}

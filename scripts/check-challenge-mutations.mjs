/** Tier A Challenge mutations. Every mutant must alter the production build
 * and fail its named owning assertion in an isolated repository copy. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'function-key-challenge-mutations-'));
const sourceFile = 'src/challenge/vector-recovery.ts';
const testFile = 'src/challenge/vector-recovery.test.ts';
const original = readFileSync(join(root, sourceFile), 'utf8');

const contractOwner = 'pins the dimension, ranges and call limits';
const fixtureOwner = 'independently reproduces every shared inner-product fixture through IPFE';
const winOwner = 'checks each win condition fail closed';
const pathOwner = 'keeps request answers on the real bounded IPFE path';
const budgetOwner = 'charges invalid and duplicate requests before validation and enforces both budgets';
const schemaOwner = 'rejects malformed results, info arguments and invalid entropy';
const infoOwner = 'info discloses only the public contract';
const samplingOwner = 'draws every coordinate uniformly from -9 through 9 by rejection sampling';
const freshOwner = 'makes every live game fresh: new coordinates and new scalars from crypto randomness';
const explainOwner = 'explains each failed condition in plain words';
const controlOwner = 'a control with the same key four times loses, and its game says why';

const mutations = [
  ['dimension changed', 'export const CHALLENGE_DIMENSION = 4;', 'export const CHALLENGE_DIMENSION = 3;', contractOwner],
  ['query budget enlarged', 'export const CHALLENGE_QUERY_LIMIT = 4;', 'export const CHALLENGE_QUERY_LIMIT = 5;', contractOwner],
  ['public budget enlarged', 'export const CHALLENGE_PUBLIC_LIMIT = 1;', 'export const CHALLENGE_PUBLIC_LIMIT = 2;', contractOwner],
  [
    'discrete-log bound reduced',
    'BigInt(CHALLENGE_DIMENSION * ENTRY_MAX * ENTRY_MAX);',
    'BigInt(CHALLENGE_DIMENSION * ENTRY_MAX * ENTRY_MAX - 1);',
    contractOwner,
  ],
  [
    'vector length validation inverted',
    'raw.length !== CHALLENGE_DIMENSION',
    'raw.length === CHALLENGE_DIMENSION',
    fixtureOwner,
  ],
  ['integer validation bypassed', "typeof entry !== 'number' || !Number.isInteger(entry)", "typeof entry !== 'number' || false", budgetOwner],
  ['lower coefficient accepted', 'entry < ENTRY_MIN || entry > ENTRY_MAX', 'entry < ENTRY_MIN - 1 || entry > ENTRY_MAX', budgetOwner],
  ['upper coefficient accepted', 'entry < ENTRY_MIN || entry > ENTRY_MAX', 'entry < ENTRY_MIN || entry > ENTRY_MAX + 1', budgetOwner],
  [
    'plaintext shortcut substituted for IPFE',
    "const result = decrypt(ciphertext, keyDer(keys.msk, y.map(BigInt)), CHALLENGE_DLOG_BOUND);\n      if (!result.dlog.found) throw new Error('The bounded IPFE decryption did not recover its promised result.');\n      const value = Number(result.dlog.value);",
    'void decrypt; void keyDer; void ciphertext;\n      const value = dot(hidden, y);',
    pathOwner,
  ],
  [
    'bounded decryption refusal removed',
    "if (!result.dlog.found) throw new Error('The bounded IPFE decryption did not recover its promised result.');",
    'if (!result.dlog.found) return dot(hidden, y);',
    pathOwner,
  ],
  ['range predicate removed from win', 'won: inRange && exact && consistent', 'won: exact && consistent', winOwner],
  ['exact-vector predicate removed from win', 'won: inRange && exact && consistent', 'won: inRange && consistent', winOwner],
  ['issued-result consistency removed from win', 'won: inRange && exact && consistent', 'won: inRange && exact', winOwner],
  [
    'three-byte answer accepted',
    "readBytes(raw, 'recover(oracle) result', { exact: CHALLENGE_DIMENSION })",
    "readBytes(raw, 'recover(oracle) result', { min: CHALLENGE_DIMENSION - 1, max: CHALLENGE_DIMENSION })",
    schemaOwner,
  ],
  [
    'nonempty info argument accepted',
    "if (!noArgument) throw new TypeError('Call oracle.info() with no argument.');",
    "if (false && !noArgument) throw new TypeError('Call oracle.info() with no argument.');",
    schemaOwner,
  ],
  ['info leaks the hidden vector', 'result_encoding: CHALLENGE_RESULT_ENCODING,', 'result_encoding: hidden.join(),', infoOwner],
  ['coordinate rejection sampling removed', 'return byte < ceiling ? ENTRY_MIN + byte % width : null;', 'return byte < ceiling + 9 ? ENTRY_MIN + byte % width : null;', samplingOwner],
  ['live coordinates fixed', 'coordinate: uniformCoordinate,', 'coordinate: () => 0,', freshOwner],
  ['live scalars fixed', 'nextScalar: randomScalar,', 'nextScalar: () => 1n,', freshOwner],
  ['range explanation shown for a wrong vector', 'detail: !evaluation.inRange', 'detail: !evaluation.exact', explainOwner],
  [
    'exact match compares only the first coordinate',
    'return left.length === right.length && left.every((value, index) => value === right[index]);',
    'return left.length === right.length && left[0] === right[0];',
    controlOwner,
  ],
];

function run(command, args) {
  return spawnSync(command, args, {
    cwd: temporary,
    encoding: 'utf8',
    timeout: 600_000,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function requirePass(command, args, label) {
  const result = run(command, args);
  if (result.error || result.status !== 0) {
    throw new Error(`${label}\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

function artifactHash() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(dist);
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(dist, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

const build = () => {
  requirePass('npm', ['run', 'build'], 'production build failed');
  return artifactHash();
};
const test = () => run('npx', ['vitest', 'run', testFile]);
const restore = () => writeFileSync(join(temporary, sourceFile), original);
const skipped = new Set([
  '.git', 'node_modules', 'dist', 'coverage', 'test-results', 'playwright-report',
  'mutation-logs', '__pycache__',
]);
const evidence = {
  recordedAt: new Date().toISOString(),
  source: sourceFile,
  baselinePassed: false,
  baselineArtifactSha256: '',
  sourceSha256: createHash('sha256').update(original).digest('hex'),
  mutations: [],
  restored: false,
  restoredArtifactSha256: '',
  allKilled: false,
};

try {
  cpSync(root, temporary, {
    recursive: true,
    filter: (path) => !relative(root, path).split(/[\\/]/).some((part) => skipped.has(part)),
  });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');

  const baselineTest = test();
  if (baselineTest.status !== 0) {
    throw new Error(`baseline focused test failed\n${baselineTest.stdout}\n${baselineTest.stderr}`);
  }
  evidence.baselinePassed = true;
  evidence.baselineArtifactSha256 = build();

  for (const [name, before, after, owner] of mutations) {
    restore();
    const current = readFileSync(join(temporary, sourceFile), 'utf8');
    if (current.split(before).length !== 2) {
      throw new Error(`${name}: mutation anchor must occur exactly once`);
    }
    writeFileSync(join(temporary, sourceFile), current.replace(before, after));
    const mutantArtifactSha256 = build();
    if (mutantArtifactSha256 === evidence.baselineArtifactSha256) {
      throw new Error(`${name}: production artifact did not change`);
    }
    const result = test();
    const output = (result.stdout + result.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    if (result.status === 0 || !output.includes(owner) || !/AssertionError|expected|Error:/.test(output)) {
      throw new Error(`${name}: named owner did not kill the mutant\n${output}`);
    }
    evidence.mutations.push({ name, owner, mutantArtifactSha256, killed: true });
    console.log(`KILLED: ${name} (${owner}).`);
  }

  restore();
  const restoredTest = test();
  evidence.restoredArtifactSha256 = build();
  evidence.restored = restoredTest.status === 0
    && evidence.restoredArtifactSha256 === evidence.baselineArtifactSha256
    && readFileSync(join(temporary, sourceFile), 'utf8') === original
    && readFileSync(join(root, sourceFile), 'utf8') === original;
  if (!evidence.restored) {
    throw new Error('restoration did not return the exact source, artifact and passing test');
  }
  evidence.allKilled = evidence.mutations.length === mutations.length;
  writeFileSync(
    join(root, 'mutation-evidence-challenge.json'),
    `${JSON.stringify(evidence, null, 2)}\n`,
  );
  console.log(`All ${mutations.length} Challenge mutations were killed; exact artifact and focused tests restored.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

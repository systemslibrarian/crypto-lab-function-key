import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_DIMENSION,
  CHALLENGE_PUBLIC_LIMIT,
  CHALLENGE_QUERY_LIMIT,
  CHALLENGE_RESULT_ENCODING,
} from './challenge/vector-recovery';
import { ENTRY_MAX, ENTRY_MIN } from './crypto/types';

const kit = resolve('python');
const read = (path: string): string => readFileSync(resolve(kit, path), 'utf8');

// The kit needs only Python 3.10 or newer. Where that is missing, the last test is skipped.
const python = spawnSync('python3', ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'], { encoding: 'utf8' });
const pythonReady = !python.error && python.status === 0;

describe('take-home Python kit', () => {
  it('states the same limits and info() text as the page game', () => {
    const game = read('oracle.py');
    expect(game).toContain(`DIMENSION = ${CHALLENGE_DIMENSION}\n`);
    expect(game).toContain(`ENTRY_MIN = ${ENTRY_MIN}\n`);
    expect(game).toContain(`ENTRY_MAX = ${ENTRY_MAX}\n`);
    expect(game).toContain(`QUERY_LIMIT = ${CHALLENGE_QUERY_LIMIT}\n`);
    expect(game).toContain(`INFO_LIMIT = ${CHALLENGE_PUBLIC_LIMIT}\n`);
    expect(game).toContain(`    "${CHALLENGE_RESULT_ENCODING}"\n`);
    expect(read('run_game.py')).toContain('TIME_LIMIT = 4.0 ');
  });

  it.skipIf(!pythonReady)('passes its own tests (python3 -m unittest)', () => {
    const run = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', 'tests'], {
      cwd: kit, encoding: 'utf8', timeout: 240_000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    const summary = run.stderr.trim().split('\n').slice(-3).join(' | ');
    console.log(`python kit: ${summary}`);
    expect(run.status, run.stderr.slice(-3000)).toBe(0);
  }, 300_000);
});

import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/basis_recovery.py?raw';
import {
  CHALLENGE_DIMENSION,
  CHALLENGE_QUERY_LIMIT,
  createFunctionKeyRecoveryChallenge,
} from './challenge/vector-recovery';

export const PYTHON_STARTER = starter;
export const PYTHON_BASIS_RECOVERY = solution;

const exercise: StudentExercise<Uint8Array> = {
  id: 'function-key-vector-recovery',
  label: 'Recover the encrypted vector',
  description:
    'Choose four authorized linear questions whose answers determine every coordinate of the hidden vector.',
  inputHint:
    'Return exactly four bytes in coordinate order. Each byte is one signed two’s-complement coordinate from −9 through 9.',
  apiHint:
    'def recover(oracle) calls info() once; request(y) accepts four integer coefficients from −9 through 9 and returns the exact integer inner product.',
  metric: {
    kind: 'recovery',
    explanation:
      `Recovery success is the fraction of fresh ${CHALLENGE_DIMENSION}-coordinate IPFE ciphertexts for which the returned signed bytes equal the encrypted vector and agree with every issued functional result. A no-query uniform guess succeeds with probability 19⁻⁴.`,
  },
  card: {
    construction:
      'A fresh four-coordinate vector encrypted by the lab’s ABDP15 inner-product construction over ristretto255.',
    game:
      'Request authorized functional keys, receive their exact decrypted inner products, and recover the whole encrypted vector.',
    budget:
      `${CHALLENGE_QUERY_LIMIT} counted functional-key requests and one free info call. Invalid and duplicate requests consume their documented call before validation or return.`,
    predict:
      'The four standard-basis queries should recover every fresh vector exactly. A fixed four-byte answer should almost always fail.',
    // The card's reading notes and links, as the shared withReadingNotes helper wrote them
    // before the Further reading list moved to src/reading.json (both papers are listed
    // there for the Challenge).
    notes: [
      'Read: Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Simple Functional Encryption Schemes for Inner Products,” Lecture Notes in Computer Science, 2015, pp. 733–751. The construction and its correctness equation explain why four basis functional keys reveal all four encrypted coordinates.',
      'Read: Dan Boneh, Amit Sahai and Brent Waters, “Functional Encryption: Definitions and Challenges,” Lecture Notes in Computer Science, 2011, pp. 253–273. The definitions keep the result scoped to authorized functionality rather than mislabeling full reconstruction as a proof break.',
    ],
    links: [
      { href: 'https://doi.org/10.1007/978-3-662-46447-2_33', label: 'Abdalla et al. (2015), via its DOI' },
      { href: 'https://doi.org/10.1007/978-3-642-19571-6_16', label: 'Boneh, Sahai and Waters (2011), via its DOI' },
    ],
  },
  starter: 'async function attack(_oracle) { return new Uint8Array(4); }',
  python: {
    starter,
    apiHint:
      'def recover(oracle) -> bytes returns exactly four signed one-byte coordinates in two’s-complement order.',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(4); }',
    pythonSource: solution,
    title: 'Ask for the four coordinate projections',
    prediction: 'Exact recovery on every fresh four-coordinate trial.',
    explanation:
      'A standard-basis vector selects one coordinate, so four independent authorized answers determine all four coordinates. This is the functionality releasing what the authority approved, not an attack on the selective-security theorem.',
  },
  createGame: () => createFunctionKeyRecoveryChallenge(),
};

export function mountFunctionKeyChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [exercise],
    kind: 'Recover',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover all four coordinates of a fresh encrypted vector using at most four authorized functional keys.',
    intro:
      'A functional key reveals one chosen inner product and nothing is hidden about that answer. Enough independent answers can determine the entire input. Your program chooses the questions, and the lab measures whether their answers recover the fresh encrypted vector exactly.',
    rules:
      'Each trial samples a fresh vector with coordinates from −9 through 9, a fresh master secret and fresh encryption randomness. Call info() at most once and request() at most four times, then return exactly four signed bytes. The checker requires exact vector equality and consistency with every answer the oracle issued; malformed calls, wrong return types, exceptions and timeouts fail closed.',
    runtimeHint:
      'Every trial receives a fresh Python namespace and fresh IPFE state. Python runs in an isolated worker with an external deadline; a timeout terminates it and a later Run starts clean.',
    traceHint:
      'The transcript contains only the public contract, requested coefficient vectors and their functional outputs. It never prints the hidden vector before scoring.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Choose a coefficient vector that isolates the first coordinate.',
        'Repeat for each remaining coordinate without exceeding four requests.',
        'Encode negative coordinates as signed one-byte two’s-complement values.',
        'Explain why this is authorized disclosure rather than a break of ABDP15 security.',
      ],
      handIn:
        'Submit your Python program, completed run identifier and successes, plus one sentence connecting four independent inner products to full vector recovery.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: {
      href: 'function-key-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'function-key-vector-recovery.json',
  });
}

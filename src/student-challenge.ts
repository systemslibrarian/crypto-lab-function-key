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
    'Choose up to four vectors y whose answers tell you every coordinate of the encrypted vector x.',
  inputHint:
    'Return exactly four bytes, one per coordinate, in order. A coordinate c becomes the byte c & 0xFF: 0 to 9 stay the same, and −1 to −9 become 255 to 247.',
  apiHint:
    'recover(oracle) may call oracle.info() once. oracle.request(y) takes a list of four whole numbers from −9 through 9 and returns the inner product of x and y. Return four bytes, one per coordinate.',
  metric: {
    kind: 'recovery',
    explanation:
      `Success rate is the share of fresh games in which the ${CHALLENGE_DIMENSION} returned coordinates are exactly the encrypted vector x (and so also agree with every answer that request() gave). A guess with no request wins with probability 19⁻⁴, about 1 in 130,000.`,
  },
  card: {
    construction:
      'A fresh vector x with four whole-number coordinates, encrypted with this lab’s ABDP15 inner-product functional encryption over ristretto255.',
    game:
      'request(y) asks the authority for a functional key for your vector y. The lab decrypts the ciphertext with that key and gives you only one number: the inner product x₁y₁ + x₂y₂ + x₃y₃ + x₄y₄. After your requests, return x.',
    budget:
      `${CHALLENGE_QUERY_LIMIT} calls to request(y) and 1 call to info(). Each y is a list of four whole numbers from −9 through 9. A repeated y still uses one of the ${CHALLENGE_QUERY_LIMIT} requests. An invalid y, a fifth request or a second info() call ends the game as an error.`,
    predict:
      'If your program sends the same vector y four times, how many coordinates of x can it be sure of? What changes when no one of the four vectors can be made from the others?',
    // The card's reading notes and links. Both papers are also in Further reading
    // (src/reading.json), with the same note for the Challenge.
    notes: [
      'Read: Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Simple Functional Encryption Schemes for Inner Products,” Lecture Notes in Computer Science, 2015, pp. 733–751. The construction and its correctness equation show that decrypting with the key for y gives exactly the inner product of x and y: the one number that each request returns here.',
      'Read: Dan Boneh, Amit Sahai and Brent Waters, “Functional Encryption: Definitions and Challenges,” Lecture Notes in Computer Science, 2011, pp. 253–273. Their definition: a functional key lets its holder learn one function of the encrypted data and nothing else. So recovering x from four answers uses the keys as issued; it does not break the scheme.',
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
      'def recover(oracle) -> bytes: oracle.info() (at most once) returns the settings; oracle.request(y) takes a list of four whole numbers from −9 through 9 and returns the inner product of x and y. Return bytes(c & 0xFF for c in coordinates).',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(4); }',
    pythonSource: solution,
    title: 'Ask for one coordinate at a time',
    prediction: 'Every game is won: 10 of 10.',
    explanation:
      'The vector y = (1, 0, 0, 0) gives the answer x₁·1 + x₂·0 + x₃·0 + x₄·0 = x₁. In the same way (0, 1, 0, 0), (0, 0, 1, 0) and (0, 0, 0, 1) give x₂, x₃ and x₄. Any four vectors of which no one can be made from the others would also work: four such equations in four unknowns have exactly one solution. Nothing here breaks the encryption. The authority gave out enough keys to reveal x. The fix is a rule for the authority, not a new cipher: refuse the key that would complete such a set of four, as the issuance gate in “Cross the authorization line” does. With only three such answers, part of x stays unknown and the program must guess.',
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
    goal: 'Recover all four coordinates of a fresh encrypted vector with at most four functional keys.',
    intro:
      'The lab encrypts a vector x with four whole-number coordinates. A functional key for a vector y lets its holder learn one number from the ciphertext and nothing else: the inner product x₁y₁ + x₂y₂ + x₃y₃ + x₄y₄. Your program chooses up to four vectors y and gets the inner product for each one. Can it work out the whole vector x from these answers?',
    rules:
      'Every game draws a fresh vector x with coordinates from −9 through 9, a fresh master secret and fresh encryption randomness. Your program may call info() once and request(y) up to four times. Then it returns four bytes, one per coordinate. You win a game when the four coordinates are exactly x; the checker also confirms that they agree with every answer that request() gave. An invalid vector, a fifth request, a second info() call, a wrong return type, an exception or a timeout ends the game as an error, never as a win.',
    runtimeHint:
      'Each game runs your program again from the start against a new game. Python runs in a separate worker. A game that takes longer than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'The record of the last game shows the info() result and each vector y that your program sent, with its answer. It never shows the encrypted vector x.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict: how many coordinates of x can one request reveal? Which vector y makes the answer equal to x₁?',
        'Write recover(oracle) so that its four requests give four different coordinates, and run 10 games.',
        'Change the program to send the same y four times. Predict the success rate, then measure it.',
        'Check the byte encoding by hand: the coordinate −3 must become the byte 253 (−3 & 0xFF).',
        'Discuss: why is this the authority giving x away, and not a break of the scheme? Which key should the authority refuse?',
      ],
      handIn:
        'Hand in your Python program, the exported experiment JSON of a completed 10-game run, and two sentences: why four such inner products determine x, and which key the authority should have refused.',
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

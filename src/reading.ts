import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

/** Relevant sections were read from the Master Catalog copies before these
 * notes were written. DOI metadata was verified on 13 December 2026. */
export const READING_DATA = {
  papers: {
    abdp15: {
      doi: '10.1007/978-3-662-46447-2_33',
      cite: 'Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Simple Functional Encryption Schemes for Inner Products,” Lecture Notes in Computer Science, 2015, pp. 733–751',
      short: 'Abdalla et al. (2015)',
      library: 'EP2015-0017',
      checkedUtc: '2026-12-13',
    },
    als16: {
      doi: '10.1007/978-3-662-53015-3_12',
      cite: 'Shweta Agrawal, Benoît Libert and Damien Stehlé, “Fully Secure Functional Encryption for Inner Products, from Standard Assumptions,” Lecture Notes in Computer Science, 2016, pp. 333–362',
      short: 'Agrawal, Libert and Stehlé (2016)',
      library: 'EP2015-0608',
      checkedUtc: '2026-12-13',
    },
    abcp16: {
      url: 'https://eprint.iacr.org/2016/011',
      cite: 'Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Better Security for Functional Encryption for Inner Product Evaluations,” IACR Cryptology ePrint Archive, Report 2016/011, 2016',
      short: 'Abdalla et al. (2016)',
      library: 'EP2016-0011',
      checkedUtc: '2026-12-13',
    },
    definitions: {
      doi: '10.1007/978-3-642-19571-6_16',
      cite: 'Dan Boneh, Amit Sahai and Brent Waters, “Functional Encryption: Definitions and Challenges,” Lecture Notes in Computer Science, 2011, pp. 253–273',
      short: 'Boneh, Sahai and Waters (2011)',
      library: 'EP2010-0543',
      checkedUtc: '2026-12-13',
    },
    ristretto: {
      doi: '10.17487/RFC9496',
      cite: 'H. de Valence, J. Grigg, M. Hamburg, I. Lovecruft, G. Tankersley and F. Valsorda, “The ristretto255 and decaf448 Groups,” RFC 9496, 2023',
      short: 'RFC 9496 (2023)',
      library: 'CL18998',
      checkedUtc: '2026-12-13',
    },
  },
  exhibits: {
    ask: [
      { paper: 'abdp15', why: 'The DDH-based construction defines the inner-product scheme and the one-functional-key answer shown in this stage.' },
      { paper: 'definitions', why: 'The security definitions distinguish permitted function outputs from information the scheme is meant to hide.' },
    ],
    decode: [
      { paper: 'abdp15', why: 'The decryption equation first yields a group element and then requires a bounded discrete-log recovery of the integer answer.' },
      { paper: 'ristretto', why: 'Appendix A supplies the concrete group encodings and vectors that pin the lab’s ristretto255 arithmetic.' },
    ],
    accumulate: [
      { paper: 'abdp15', why: 'The selective game restricts requested functions to equal outputs on both challenge messages; independent outputs can still determine the message.' },
      { paper: 'definitions', why: 'The general framework explains why the released functions, rather than an informal one-answer slogan, define what is authorized.' },
    ],
    cross: [
      { paper: 'abdp15', why: 'The construction makes each functional key a linear equation in the master secret, so a basis of keys determines that secret.' },
      { paper: 'als16', why: 'The later constructions provide adaptive security without turning this selective construction into an adaptive one.' },
      { paper: 'abcp16', why: 'The original authors’ follow-up gives generic adaptive constructions under several assumptions; it replaces rather than re-proves this construction.' },
    ],
    evidence: [
      { paper: 'ristretto', why: 'Use the published encoding and map vectors to audit the concrete group layer separately from the locally derived IPFE fixtures.' },
    ],
    challenge: [
      { paper: 'abdp15', why: 'The construction and its correctness equation explain why four basis functional keys reveal all four encrypted coordinates.' },
      { paper: 'definitions', why: 'The definitions keep the result scoped to authorized functionality rather than mislabeling full reconstruction as a proof break.' },
    ],
  },
  labels: {
    ask: 'Ask one question',
    decode: 'Decode the bounded answer',
    accumulate: 'Watch knowledge accumulate',
    cross: 'Cross the authorization line',
    evidence: 'Evidence',
    challenge: 'Challenge',
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, {
    exhibitOrder: ['cross', 'ask', 'decode', 'accumulate', 'evidence', 'challenge'],
  });
}

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { readingEntries, renderReadingSection } from 'crypto-lab-hidden-bit/experiments';
import { READING_DATA } from './reading';

const ROOT = new URL('..', import.meta.url);

describe('Further reading data', () => {
  it('pins the verified DOI list and first-use display order', () => {
    expect(Object.values(READING_DATA.papers).flatMap((paper) => 'doi' in paper ? [paper.doi] : [])).toEqual([
      '10.1007/978-3-662-46447-2_33',
      '10.1007/978-3-662-53015-3_12',
      '10.1007/978-3-642-19571-6_16',
      '10.17487/RFC9496',
    ]);
    expect(readingEntries(
      READING_DATA,
      ['cross', 'ask', 'decode', 'accumulate', 'evidence', 'challenge'],
    ).map(({ paper }) => paper.library)).toEqual([
      'EP2015-0017',
      'EP2015-0608',
      'EP2016-0011',
      'EP2010-0543',
      'CL18998',
    ]);
  });

  it('names real exhibit anchors and keeps card-note prose free of decimal fractions', () => {
    const sources = [
      readFileSync(new URL('index.html', ROOT), 'utf8'),
      readFileSync(new URL('src/student-challenge.ts', ROOT), 'utf8'),
    ].join('\n');
    for (const id of Object.keys(READING_DATA.exhibits)) {
      if (id === 'challenge') expect(sources).toContain(`id: 'function-key-vector-recovery'`);
      else expect(sources).toContain(`id="panel-${id}"`);
    }
    for (const notes of Object.values(READING_DATA.exhibits)) {
      for (const note of notes) expect(note.why).not.toMatch(/\b\d+\.\d+\b/);
    }
  });

  it('renders DOI text that exactly matches each DOI href', () => {
    const markup = renderReadingSection(READING_DATA);
    for (const paper of Object.values(READING_DATA.papers)) {
      if ('doi' in paper) {
        expect(markup).toContain(`href="https://doi.org/${paper.doi}"`);
        expect(markup).toContain(`>doi:${paper.doi}</a>`);
      }
    }
  });
});

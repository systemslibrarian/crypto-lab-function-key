import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The Further reading list lives in src/reading.json. scripts/reading-sync.mjs writes it into the static
 * section in index.html and into the README; `npm run reading:write` rewrites both from the data.
 *
 * Each entry's label names the stages (tabs) that draw on the source, and its note has one
 * "Stage: why" part per stage, in the same order.
 */

interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly officialSource?: string;
  readonly linkLabel?: string;
  readonly noDoiReason?: string;
  readonly catalogId: string;
  readonly checkedUtc: string;
  readonly note: string;
}

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const records = JSON.parse(read('./reading.json')) as ReadingRecord[];
const html = read('../index.html');

// Each tab's panel id and name, read after the number span inside the tab.
const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*data-panel="([a-z]+)"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?\s*([^<]+)<\/button>/g)].map(
  (m) => ({ panel: m[1]!, name: m[2]!.trim() }),
);
const tabFor = (name: string) => tabs.find((tab) => tab.name === name);

const START = '<!-- BEGIN GENERATED FURTHER READING -->';
const END = '<!-- END GENERATED FURTHER READING -->';
function between(text: string): string {
  const a = text.indexOf(START);
  const b = text.indexOf(END);
  if (a < 0 || b < a) throw new Error(`markers ${START} … ${END} not found`);
  return text.slice(a + START.length, b);
}
const escape = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

describe('Further reading data', () => {
  it('pins the reviewed catalog records and verified identifiers, in reading order', () => {
    expect(records.map(({ catalogId }) => catalogId)).toEqual([
      'EP2015-0017',
      'CL16746',
      'EP2015-0608',
      'EP2016-0011',
      'EP2010-0543',
      'CL18614',
      'CL18998',
      'EP2017-0038',
    ]);
    expect(records.map(({ doi }) => doi)).toEqual([
      '10.1007/978-3-662-46447-2_33',
      '10.1007/978-3-662-46447-2_35',
      '10.1007/978-3-662-53015-3_12',
      null,
      '10.1007/978-3-642-19571-6_16',
      '10.1090/s0025-5718-1978-0491431-9',
      '10.17487/RFC9496',
      '10.1007/978-3-662-54388-7_2',
    ]);
    for (const record of records) expect(record.checkedUtc).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('names real stage anchors, with a note for each, and keeps note prose free of decimal fractions', () => {
    expect(tabs.map(({ panel }) => panel)).toEqual(['ask', 'decode', 'accumulate', 'cross', 'evidence', 'challenge']);
    expect(read('./student-challenge.ts')).toContain(`id: 'function-key-vector-recovery'`);
    for (const record of records) {
      let from = 0;
      for (const name of record.label.split(', ')) {
        const tab = tabFor(name);
        expect(tab, `${record.label} names a tab`).toBeDefined();
        expect(html).toContain(`id="panel-${tab!.panel}"`);
        const start = record.note.indexOf(`${name}: `, from);
        expect(start, `${record.label}: no note for ${name}`).toBeGreaterThanOrEqual(0);
        from = start + 1;
      }
      expect(record.note).not.toMatch(/\b\d+\.\d+\b/);
    }
  });

  it('renders DOI text that exactly matches each DOI href, and the one source without a DOI says why', () => {
    const section = between(html);
    for (const record of records) {
      if (record.doi) {
        expect(section).toContain(`href="https://doi.org/${record.doi}"`);
        expect(section).toContain(`>doi:${record.doi}</a>`);
      } else {
        expect(record.officialSource).toMatch(/^https:\/\//);
        expect(record.linkLabel).toBe('Official source (no DOI)');
        expect(record.noDoiReason?.length).toBeGreaterThan(20);
      }
    }
  });

  it('keeps the Challenge card notes on listed Challenge sources, with no DOI text in their prose', () => {
    const challenge = read('./student-challenge.ts');
    const notes = [...challenge.matchAll(/'Read: ([^']+)'/g)].map((m) => m[1]!);
    const hrefs = [...challenge.matchAll(/href: '(https:\/\/doi\.org\/[^']+)'/g)].map((m) => m[1]!);
    expect(notes).toHaveLength(2);
    expect(hrefs).toHaveLength(2);
    hrefs.forEach((href, i) => {
      const listed = records.find((record) => record.doi && href === `https://doi.org/${record.doi}`);
      expect(listed?.label.split(', ')).toContain('Challenge');
      expect(notes[i]).toContain(listed!.citation.replace(/\.$/, ''));
      expect(notes[i]).not.toMatch(/\b\d+\.\d+\b/);
    });
  });
});

describe('Further reading copies', () => {
  it('index.html and the README carry the generated list', () => {
    expect(() =>
      execFileSync('node', [new URL('../scripts/reading-sync.mjs', import.meta.url).pathname, 'check'], { stdio: 'pipe' }),
    ).not.toThrow();
    const section = between(html);
    const readme = between(read('../README.md'));
    for (const record of records) {
      expect(section).toContain(escape(record.citation));
      expect(readme).toContain(record.citation);
    }
  });
});

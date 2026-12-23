import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SOLUTION = readFileSync(
  new URL('../python/solutions/basis_recovery.py', import.meta.url),
  'utf8',
);
const NEGATIVE = `def recover(oracle) -> bytes:
    oracle.info()
    return bytes([127, 127, 127, 127])
`;

// The worked solution with its idea removed: the same key (1, 0, 0, 0) four times.
const CONTROL = SOLUTION.replace('basis[index] = 1', 'basis[0] = 1');

async function runError(page: Page, source: string): Promise<string> {
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', {
    timeout: 240_000,
  });
  await expect(page.locator('#student-completed')).toHaveText('0');
  return (await page.locator('#student-state').textContent()) ?? '';
}

async function runBatch(page: Page, source: string, trials: number): Promise<number> {
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
    timeout: 240_000,
  });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

test.describe('Python Function Key vector-recovery Challenge', () => {
  test.setTimeout(360_000);

  test('uses the shared panel, exact entry callout, legacy redirects and lazy runtime', async ({ page }) => {
    const pyodideRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pyodideRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await page.locator('.challenge-callout a').click();
    await expect(page.locator('#challenge h2').first()).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Recover');
    await expect(page.locator('.challenge-level')).toHaveText('Advanced');
    await expect(page.locator('#challenge')).toHaveAttribute('data-runner-release', '2026.12.10.1');
    await expect(page.locator('#challenge')).toHaveAttribute('data-pyodide-version', '314.0.8');
    await expect(page.locator('#student-code')).toHaveValue(/^def recover\(oracle\) -> bytes:/);
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'function-key-python-kit.zip');
    expect(pyodideRequests).toEqual([]);

    for (const anchor of ['student-adversary', 'attack-challenge', 'challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#student-code')).toBeVisible();
    }
    expect(pyodideRequests).toEqual([]);
  });

  test('recovers every fresh vector, rejects an out-of-range control and preserves the result lifecycle', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#challenge');
    expect(await runBatch(page, SOLUTION, 10)).toBe(10);
    const firstId = await page.locator('#student-state').getAttribute('data-run-id');

    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', firstId!);

    expect(await runBatch(page, NEGATIVE, 10)).toBe(0);
    const secondId = await page.locator('#student-state').getAttribute('data-run-id');
    expect(secondId).not.toBe(firstId);
    await expect(page.locator('#student-stat-explanation')).toContainText('19⁻⁴');

    await page.locator('#student-run').click();
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
      timeout: 240_000,
    });
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(secondId);

    await page.locator('#student-code').fill('def recover(oracle) -> bytes:\n    return (bytes(2), bytes(2))\n');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', {
      timeout: 240_000,
    });
    await expect(page.locator('#student-state')).toContainText('must return bytes');
  });

  test('the control with one key four times loses, and each broken rule ends the game in plain words', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#challenge');
    expect(CONTROL).not.toBe(SOLUTION);
    // The control returns (x1, x1, x1, x1): it wins only when all four coordinates are equal,
    // probability 19^-3 per game. Two or more wins in 10 games has probability below 1e-6.
    expect(await runBatch(page, CONTROL, 10)).toBeLessThanOrEqual(1);
    await expect(page.locator('#student-trial')).toContainText(/Vector recovery rejected|Encrypted vector recovered/);

    const basis = '[oracle.request([1 if i == j else 0 for j in range(4)]) for i in range(4)]';
    expect(await runError(page, 'def recover(oracle) -> bytes:\n    oracle.request([10, 0, 0, 0])\n    return bytes(4)\n'))
      .toContain('coordinate 0 must be from -9 through 9');
    expect(await runError(page, 'def recover(oracle) -> bytes:\n    oracle.request([1, 0, 0])\n    return bytes(4)\n'))
      .toContain('needs a list of exactly 4 integers');
    expect(await runError(page, `def recover(oracle) -> bytes:\n    xs = ${basis}\n    try:\n        oracle.request([0, 0, 0, 0])\n    except Exception:\n        pass\n    return bytes(v & 0xFF for v in xs)\n`))
      .toContain('Over budget: this game allows 4 oracle calls');
    expect(await runError(page, 'def recover(oracle) -> bytes:\n    oracle.info()\n    oracle.info()\n    return bytes(4)\n'))
      .toContain('at most 1 calls');
    expect(await runError(page, 'def recover(oracle) -> bytes:\n    return bytes(5)\n'))
      .toContain('must be exactly 4 bytes, but you sent 5');
    expect(await runError(page, 'def recover(oracle) -> bytes:\n    return [248, 3, 0, 9]\n'))
      .toContain('must return bytes');
  });

  test('a Challenge link lands with the Challenge heading below the sticky site header', async ({ page }) => {
    const landing = async (): Promise<void> => {
      await expect(page.locator('#challenge h2').first()).toBeVisible();
      await expect.poll(async () => page.evaluate(() => {
        const bar = document.querySelector('.cl-topbar')!.getBoundingClientRect();
        const heading = document.querySelector('#challenge h2')!.getBoundingClientRect();
        return heading.top >= bar.bottom && heading.bottom <= innerHeight;
      })).toBe(true);
    };
    await page.goto('.');
    await page.locator('.challenge-callout a').click();
    await landing();
    for (const anchor of ['challenge', 'student-adversary']) {
      await page.goto('about:blank');
      await page.goto(`./#${anchor}`);
      await landing();
    }
  });

  test('Challenge and Further reading have zero axe violations in the production build', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./#challenge');
    await expect(page.locator('#student-code')).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

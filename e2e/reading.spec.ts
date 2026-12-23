import { expect, test } from '@playwright/test';

const EXPECTED = [
  'https://doi.org/10.1007/978-3-662-46447-2_33',
  'https://doi.org/10.1007/978-3-662-46447-2_35',
  'https://doi.org/10.1007/978-3-662-53015-3_12',
  'https://eprint.iacr.org/2016/011',
  'https://doi.org/10.1007/978-3-642-19571-6_16',
  'https://doi.org/10.1090/s0025-5718-1978-0491431-9',
  'https://doi.org/10.17487/RFC9496',
  'https://doi.org/10.1007/978-3-662-54388-7_2',
] as const;

test('Further reading is initially visible outside main with pinned sources and matching DOI text', async ({ page }) => {
  await page.goto('.');
  const section = page.locator('#further-reading');
  await expect(section).toBeVisible();
  await expect(page.locator('main #further-reading')).toHaveCount(0);
  await expect(section.getByRole('heading', { name: 'Further reading' })).toBeVisible();
  await expect(section.locator('li')).toHaveCount(8);
  expect(await section.locator('li > a').evaluateAll(
    (links) => links.map((link) => (link as HTMLAnchorElement).href),
  )).toEqual(EXPECTED);
  for (const link of await section.locator('a[href^="https://doi.org/"]').all()) {
    const href = await link.getAttribute('href');
    await expect(link).toHaveText(`doi:${href!.replace('https://doi.org/', '')}`);
  }
});

import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { auditContrast, formatContrastFailures } from './contrast';
import { auditControlNames, formatControlNameFailures } from './control-names';
import { auditNonText } from './nontext';
import { NONTEXT_BASELINE } from './nontext-baseline';
import { assertThisLab } from './identity';

export const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** A phone-width viewport, for the WCAG 1.4.10 reflow half of the gate. */
export const NARROW = { width: 380, height: 800 };

/**
 * Shared machinery for the WCAG gate.
 *
 * Five rules govern everything here, and each one corrects something the gate
 * this replaces did:
 *
 *  1. NOTHING IS INJECTED INTO THE PAGE BEFORE A SCAN. The old spec pushed
 *     `animation:none!important; transition:none!important` through
 *     `addStyleTag`. That BYPASSES this lab's own
 *     `@media (prefers-reduced-motion: reduce)` block instead of exercising it,
 *     so the one rendering a reduced-motion reader actually gets — `.panel` and
 *     `.reveal` with their animations cancelled by the stylesheet's own rule —
 *     was never once the rendering that got scanned. This gate sets the
 *     preference through `emulateMedia`, asserts from inside the page that it
 *     took effect (`test.use({ reducedMotion })` silently does nothing on
 *     Playwright 1.61.1), and injects nothing.
 *
 *  2. IT FORCED EVERY PANEL VISIBLE FROM SCRIPT. The old drive stripped every
 *     `[hidden]` attribute and set every `<details>.open` by JS before its only
 *     scan. Stripping `hidden` puts all six tabpanels on screen AT ONCE — a
 *     rendering no reader can reach and axe then scans instead of the real one
 *     — and script-opening the disclosures means the SHUT state, which is what
 *     every reader arrives at, was never scanned at all. This gate switches
 *     tabs by clicking them and opens each disclosure through its `<summary>`,
 *     which is the route a reader has, and scans before and after.
 *
 *  3. IT DROVE BLIND AND THEN THREW THE STATES AWAY. The old drive clicked
 *     every button whose label matched a regex, swallowed every failure with
 *     `.catch(() => {})`, waited a fixed 120ms per tab, and scanned ONCE at the
 *     end — so in a lab shaped like this one the out-of-range branch, the
 *     rank-deficient refusal, the recovered-master alarm and the failing
 *     fixture row would all have been overwritten before anything measured
 *     them, and a click that silently did nothing would look identical to one
 *     that worked. This drive names every control it touches, asserts a real
 *     completion signal after each, and scans after every step, at 1280 and
 *     380 in the one theme this fleet ships.
 *
 *  4. `violations` IS NOT THE WHOLE ORACLE. See `scan`. The surfaces that carry
 *     this lab's meaning are `color-mix()` fills axe files under `incomplete`
 *     rather than judging: the alarm-tinted row fill that marks the
 *     deliberately wrong fixture and every out-of-range boundary row, and
 *     `.btn-primary:hover`. Every accent surface is a second case, because it
 *     resolves through the `var(--accent, #35d6bb)` chain inside
 *     `--accent-live`, which axe has no reason to follow — that holds now the
 *     catalog has assigned `--accent: #ffb84d` exactly as it held while the
 *     token was undefined. So is an `aria-label` on a role-less element.
 *
 *  5. IT HAD NO REFLOW, NON-TEXT-CONTRAST OR GENERATED-CONTENT ORACLE. The old
 *     spec hand-rolled one luminance check over two input selectors, reading
 *     the DECLARED `border-top-color` and `background-color` — blind to
 *     `color-mix()`, to composited backdrops, to every `.btn`, `.tab-btn`,
 *     `.dim-cell` and `.swatch` control, and to all states past first paint.
 *     `nontext.ts` replaces it with a measured oracle over every control at
 *     every driven state, and `expectNoHorizontalOverflow` adds the 1.4.10
 *     check axe has no rule for.
 */

/**
 * Wait for every running animation and transition to drain.
 *
 * Two rAFs are not enough. A transition sampled mid-flight has a colour that
 * exists in no state of the page, and axe will happily report it: elsewhere in
 * this fleet that produced a phantom 2.00:1 failure on a button whose settled
 * ratio is 9:1. Transitions also drain in waves rather than in one batch, so a
 * poll for "nothing running right now" can exit through a gap between waves —
 * hence six consecutive quiet frames rather than one.
 *
 * Bounded three ways, because a gate that can hang is a gate nobody runs:
 * animations that never finish (`iterations: Infinity`) are excluded from the
 * quiescence test rather than waited on, a wall-clock budget inside the page
 * gives up and proceeds, and Playwright's own timeout is the backstop.
 *
 * Under the reduced motion this gate asserts, `styles.css`'s reduced-motion
 * block cancels every transition, and this lab declares no animation at all —
 * decorative motion is banned and nothing here is animated — so
 * `getAnimations()` is normally empty and this returns on the sixth frame. It
 * stays because the shared top bar's `.cl-btn` transitions are declared
 * OUTSIDE the lab's `@media` block — `* { transition: none !important }` wins
 * today, but that is a property of the current stylesheet, not of the page.
 */
export async function settle(page: Page, budgetMs = 4000): Promise<void> {
  await page.waitForFunction(
    (budget: number) => {
      const w = window as unknown as { __quietFrames?: number; __settleStart?: number };
      if (w.__settleStart === undefined) w.__settleStart = performance.now();
      const done = (): boolean => {
        w.__quietFrames = 0;
        w.__settleStart = undefined;
        return true;
      };
      const running = document.getAnimations().filter((a) => {
        if (a.playState !== 'running') return false;
        const timing = a.effect?.getComputedTiming?.();
        // An infinite decorative animation never drains; waiting on it hangs.
        return timing?.iterations !== Infinity;
      });
      w.__quietFrames = running.length === 0 ? (w.__quietFrames ?? 0) + 1 : 0;
      if (w.__quietFrames >= 6) return done();
      if (performance.now() - (w.__settleStart ?? 0) > budget) return done();
      return false;
    },
    budgetMs,
    { timeout: 20_000, polling: 'raf' }
  );
}

/**
 * Assert that reduced motion left the page visible, not merely un-animated.
 *
 * The failure mode this guards against is an element whose only route to its
 * visible state is an animation, in a stylesheet whose reduced-motion block
 * cancels that animation without restoring its end state — the element then
 * renders at `opacity: 0` for every reader with the preference set. This lab
 * has EXACTLY that shape in miniature: `@keyframes fade` and `@keyframes
 * reveal` both start `from { opacity: 0 }`, and every tab panel and every
 * stepper line rides one of them. The reduced-motion block cancels both with
 * `animation: none`, which restores the static `opacity: 1` — correct today,
 * and this assertion is what makes that a measurement rather than a reading.
 *
 * `aria-hidden` subtrees are excluded; what this lab hides is decorative
 * verdict/pill glyphs beside their own words — see `contrast.ts`.
 */
async function expectNotBlank(page: Page, label: string): Promise<void> {
  const invisible = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .trim();
      if (!own) continue;
      // Deliberately hidden subtrees are not "blank", they are closed.
      if (!(el as HTMLElement).checkVisibility?.({ checkVisibilityCSS: true })) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      let effective = 1;
      let node: Element | null = el;
      while (node) {
        effective *= parseFloat(getComputedStyle(node).opacity);
        node = node.parentElement;
      }
      if (effective === 0) {
        out.push(`${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').trim()}`);
      }
    }
    return Array.from(new Set(out));
  });
  expect(invisible, `no visible text may render at opacity 0 in state: ${label}`).toEqual([]);
}

/**
 * Uncaught page errors and console errors, collected from the moment the page
 * is created. Every panel here renders synchronously at first activation, so a
 * renderer that throws leaves that tabpanel EMPTY — and an empty region is
 * exactly what a scan reports as perfectly accessible. Attach before `boot`,
 * assert after the drive.
 */
export function watchPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

/**
 * Exactly one banner landmark.
 *
 * The shared `.cl-topbar` carries an explicit `role="banner"`. This lab's own
 * hero is a `<div class="cl-hero">`, not a `<header>`, so nothing here implies
 * a second banner today — but the shared bar's `dedupeBanner()` exists because
 * other labs in this fleet DID ship one, and the hero markup is the part of
 * this page most likely to be re-templated from a lab that uses `<header>`.
 * Asserting the OUTCOME rather than the markup is what catches that edit.
 */
export async function assertSingleBanner(page: Page): Promise<void> {
  const banners = await page.evaluate(() => {
    const scoped = new Set(['MAIN', 'ARTICLE', 'ASIDE', 'NAV', 'SECTION']);
    const isBanner = (el: Element): boolean => {
      if (el.getAttribute('role') === 'banner') return true;
      if (el.tagName !== 'HEADER') return false;
      if (el.getAttribute('role')) return false; // explicit non-banner role wins
      for (let p = el.parentElement; p; p = p.parentElement) if (scoped.has(p.tagName)) return false;
      return true;
    };
    return [...document.querySelectorAll('header,[role="banner"]')].filter(isBanner).length;
  });
  expect(banners, 'exactly one banner landmark').toBe(1);
}

/**
 * List semantics survive their styling.
 *
 * This lab's one list is the Verify Workbench pipeline: `ol.stage-list` styled
 * `list-style: none`, which is exactly the declaration that makes Safari and
 * VoiceOver DROP the list's implicit role. `verifyWorkbench.ts` compensates
 * the documented way — an explicit `role="list"` on the `<ol>` and
 * `role="listitem"` on every `.stage` — so here, unlike most of this fleet, an
 * explicit role on a list is the fix rather than the defect. What is asserted
 * is therefore the SHAPE of that fix: any explicit role on a `ul`/`ol` must be
 * `list` (any other value orphans every `<li>` under it), and a `role="list"`
 * must never sit on an empty element, because axe applies
 * `aria-required-children` to the explicit role and fails it the day the
 * pipeline renders with no stages. Roles can be assigned as JS properties in
 * an element-creation helper, so ask the DOM rather than grepping the source.
 */
export async function assertListSemantics(page: Page): Promise<void> {
  const broken = await page.$$eval('ul[role], ol[role]', (els) =>
    els
      .filter((e) => e.getAttribute('role') !== 'list' || e.children.length === 0)
      .map(
        (e) =>
          `${e.tagName.toLowerCase()}[role=${e.getAttribute('role')}] with ${e.children.length} children`
      )
  );
  expect(
    broken,
    'an explicit non-list role on a list deletes its semantics; an empty role="list" fails aria-required-children'
  ).toEqual([]);
}

/**
 * Navigate, pin the theme, and assert the page really rendered.
 *
 * Reduced motion is emulated BEFORE navigation and then asserted in-page,
 * because `test.use({ reducedMotion })` and the `reducedMotion` config key are
 * measured no-ops on Playwright 1.61.x, and because injecting a
 * motion-suppressing stylesheet would bypass this lab's own
 * `prefers-reduced-motion` block instead of exercising it.
 *
 * The defaults are asserted at length because `main.ts` renders each stage
 * lazily on first activation. A navigation that resolves proves nothing: a
 * renderer that threw would leave `#panel-ask` empty, and an EMPTY REGION IS
 * EXACTLY WHAT A SCAN REPORTS AS PERFECTLY ACCESSIBLE.
 */
export async function boot(page: Page, theme: 'dark' | 'light'): Promise<void> {
  page.setDefaultTimeout(20_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript((t) => {
    // Shared Python runs in a sandboxed opaque-origin iframe. Playwright init
    // scripts also run there, where even reading `window.localStorage` raises
    // a SecurityError. Test the origin before touching that property so the
    // gate does not manufacture a pageerror while auditing the sandbox.
    if (location.origin !== 'null') localStorage.setItem('theme', t);
  }, theme);
  /* Not page.goto: a suite that navigates and starts asserting cannot
   * tell this lab's server from anyone else's. See e2e/identity.ts. */
  await assertThisLab(page, '.');
  expect(
    await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
    'reduced-motion emulation must actually be in effect'
  ).toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await assertSingleBanner(page);
  await assertListSemantics(page);

  // ── The page really rendered ────────────────────────────────────────────
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('.tab-btn')).toHaveCount(6);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('Function Key');

  await expect(page.locator('a.cl-skip-link')).toHaveAttribute('href', '#app');
  await expect(page.locator('#app')).toHaveCount(1);
  await expect(
    page.locator('#theme-toggle, #themeToggle, .theme-toggle, .theme-toggle-btn, [data-theme-toggle]')
  ).toHaveCount(0);

  // ── --accent carries its central assignment, and the fallback still paints ──
  // This asserted `--accent` was UNDEFINED until the catalog assigned it on
  // 2026-09-30. The premise changed; the test did not go away. Both halves are
  // load-bearing: the first pins the assigned value so a sweep cannot silently
  // re-tint the lab, and the second removes the property at runtime to confirm
  // `var(--accent, #35d6bb)` still paints — which is what keeps this repo
  // correct for the 58 labs in the fleet that still define no accent at all.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
    ),
    '--accent must carry the centrally assigned value'
  ).toBe('#ffb84d');
  expect(
    await page.evaluate(() => {
      const root = document.documentElement;
      const had = root.style.getPropertyValue('--accent');
      root.style.setProperty('--accent', 'initial');
      const painted = getComputedStyle(root).getPropertyValue('--accent-live').trim();
      if (had) root.style.setProperty('--accent', had);
      else root.style.removeProperty('--accent');
      return painted;
    }),
    'the consumer fallback must still paint when --accent is absent'
  ).toBe('#35d6bb');

  // ── The scenario bar is the FIRST interactive thing on the page ─────────
  // Not a layout preference: the controls used to start ~998px down on desktop
  // and ~1893px down on a phone. Asserting the order here keeps that fixed.
  await expect(page.locator('#scenario-host .scenario')).toHaveCount(1);
  const scenarioBeforeStages = await page.evaluate(() => {
    const sc = document.querySelector('#scenario-host');
    const nav = document.querySelector('.stages-nav');
    if (!sc || !nav) return false;
    return !!(sc.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(scenarioBeforeStages, 'the scenario bar must precede the stage list').toBe(true);

  // ── The arrival stage is rendered and already computed ──────────────────
  // Stage 1 runs a real Setup, Encrypt, n basis-key decryptions AND one
  // functional-key decryption at mount.
  await expect(page.locator('#panel-ask [data-verdict="correctness"]')).toContainText(
    'MATCHES THE WEIGHTED SUM'
  );
  await expect(page.locator('#panel-ask [data-verdict="authority-recovery"]')).toContainText(
    'RECOVERED FROM THE CIPHERTEXT'
  );
  await expect(page.locator('#panel-ask [data-field="analyst-answer"]')).toHaveText('15');
  await expect(page.locator('#panel-ask [data-field="authority-vector"]')).toHaveText('(3, 1, 4, 1)');
  for (const id of ['decode', 'accumulate', 'cross', 'evidence']) {
    await expect(page.locator(`#panel-${id}`)).toBeHidden();
    await expect(page.locator(`#panel-${id}`)).toBeEmpty();
  }

  // ── Every shipped control default ───────────────────────────────────────
  for (const [i, v] of ['3', '1', '4', '1'].entries()) {
    await expect(page.locator(`input[data-vec="x"][data-index="${i}"]`)).toHaveValue(v);
  }
  for (const [i, v] of ['2', '0', '1', '5'].entries()) {
    await expect(page.locator(`input[data-vec="y"][data-index="${i}"]`)).toHaveValue(v);
  }
  await expect(page.locator('#n-select')).toHaveValue('4');
  await expect(page.locator('[data-field="scenario-expected"]')).toHaveText('15');

  // ── Disclosures ship SHUT ───────────────────────────────────────────────
  // The gate opens them by clicking their summary; none may arrive open.
  await expect(page.locator('#panel-ask details.disclose[open]')).toHaveCount(0);

  await settle(page);
  await expectNotBlank(page, `${theme} first paint`);
}

/**
 * Open every closed disclosure in a panel THE WAY A READER DOES — by clicking
 * its summary — and scan each newly revealed body.
 *
 * Never `.open = true` from script. The gate this replaces stripped `[hidden]`
 * and forced every `<details>` open before its single scan, which both states
 * a rendering the page never produces and destroys the ability to catch the
 * `[hidden]` cascade trap.
 */
async function openDisclosures(
  page: Page,
  panelId: string,
  scanAt: (s: string) => Promise<void>,
  label: string
): Promise<void> {
  const summaries = page.locator(`${panelId} details.disclose:not([open]) > summary`);
  const n = await summaries.count();
  for (let i = 0; i < n; i++) {
    const s = page.locator(`${panelId} details.disclose:not([open]) > summary`).first();
    if ((await s.count()) === 0) break;
    const text = (await s.innerText()).trim().slice(0, 40);
    await s.click();
    await scanAt(`${label}: disclosure open — ${text}`);
  }
  await expect(page.locator(`${panelId} details.disclose:not([open])`)).toHaveCount(0);
}

/**
 * Assert the page does not require horizontal scrolling.
 *
 * WCAG 1.4.10 (Reflow, AA). axe has no rule for this at all. This lab's long
 * values are 64-byte hex runs — every `.field-value` and `.eq-derivation`
 * relies on `overflow-wrap: anywhere` instead of a scroll region, and the
 * `.sig-pair` grid collapses to one column at 640px — so the shapes at risk
 * are a new unwrapped `<code>` run or a grid item whose automatic minimum size
 * is the min-content of a 128-char line. At 380px that is precisely what this
 * check exists to catch.
 */
export async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    if (doc.scrollWidth <= doc.clientWidth) return null;

    // Only elements that actually push the DOCUMENT sideways are culprits. A
    // wide box inside an `overflow: auto` wrapper has a huge bounding rect but
    // is clipped by its scroller and contributes nothing to the document's
    // scroll width — naming it sends you off fixing the wrong element.
    const clipped = (el: Element): boolean => {
      // An absolutely positioned box is clipped by its CONTAINING BLOCK, not by
      // the nearest scroller, so skip ancestors that do not establish one.
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed') return false;
      let needPositioned = pos === 'absolute';
      let n = el.parentElement;
      while (n && n !== doc) {
        const style = getComputedStyle(n);
        if (needPositioned) {
          if (
            style.position === 'static' &&
            style.transform === 'none' &&
            style.filter === 'none' &&
            style.perspective === 'none' &&
            !style.contain.includes('paint') &&
            !style.contain.includes('layout')
          ) {
            n = n.parentElement;
            continue;
          }
          needPositioned = false;
        }
        const ox = style.overflowX;
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
        n = n.parentElement;
      }
      return false;
    };

    const over = Array.from(document.querySelectorAll('body *'))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter((x) => x.r.width > 0 && x.r.right > doc.clientWidth + 1)
      .sort((a, b) => b.r.right - a.r.right);
    const widest = over.filter((x) => !clipped(x.el))[0] ?? over[0];
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      widest: widest
        ? `${clipped(widest.el) ? '[clipped] ' : ''}${widest.el.tagName.toLowerCase()}${widest.el.id ? '#' + widest.el.id : ''}` +
          `${widest.el.getAttribute('class') ? '.' + widest.el.getAttribute('class')!.trim().split(/\s+/).join('.') : ''}` +
          ` @${Math.round(widest.r.width)}px right=${Math.round(widest.r.right)}`
        : '(none identified)',
    };
  });
  expect(overflow, `page must not scroll horizontally in state: ${label}`).toBeNull();
}

/**
 * Every scrolling container must be operable from the keyboard (WCAG 2.1.1).
 * If it holds no focusable content it needs `tabindex="0"`, so it becomes a
 * focus target arrow keys can then scroll.
 *
 * This lab currently avoids scrollers on purpose — long hex wraps via
 * `overflow-wrap: anywhere` — so the assertion is usually vacuous here. It
 * runs at every state anyway, because the requirement MATERIALISES the moment
 * someone reaches for `overflow-x: auto` on a wide value or table (the
 * stylesheet already carries an unused `.table-wrap` rule inviting exactly
 * that), and a scroller born without a keyboard route is invisible to axe.
 */
export async function expectScrollersReachable(page: Page, label: string): Promise<void> {
  const unreachable = await page.evaluate(() => {
    const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
    return Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .filter((el) => {
        const cs = getComputedStyle(el);
        return ['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY);
      })
      .filter((el) => el.tabIndex < 0 && !el.querySelector(FOCUSABLE))
      .map(
        (el) =>
          `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').trim()}` +
          ` (${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight})`
      );
  });
  expect(
    Array.from(new Set(unreachable)),
    `scrolling regions with no keyboard route in state: ${label}`
  ).toEqual([]);
}

/**
 * Nothing may be focusable while it paints nothing (WCAG 2.4.3 / 2.4.7).
 *
 * `opacity: 0` with `pointer-events: none` is NOT hiding: the element keeps
 * `tabIndex: 0`, so a keyboard reader tabs to a control that is not on screen
 * and the focus ring lands nowhere. `display: none` and `visibility: hidden`
 * DO remove an element from the tab order, so those are skipped rather than
 * flagged — the failure is specifically the invisible-but-tabbable pair. The
 * `hidden` tabpanels here take the `display: none` route, which is why five
 * panels' worth of buttons are legitimately absent from the tab order.
 *
 * Off-screen-but-focusable is the WCAG-sanctioned skip-link idiom and is
 * deliberately not flagged: the shared skip link parks at `top:-3rem` with
 * full opacity and slides in on focus. The drive scans it focused.
 */
export async function expectNoInvisibleFocusTargets(page: Page, label: string): Promise<void> {
  const bad = await page.evaluate(() => {
    const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE))) {
      if (el.tabIndex < 0) continue;
      // display:none / visibility:hidden already remove it from the tab order.
      if (!el.checkVisibility?.({ checkVisibilityCSS: true })) continue;
      let effective = 1;
      for (let n: Element | null = el; n; n = n.parentElement) {
        effective *= parseFloat(getComputedStyle(n).opacity);
      }
      const r = el.getBoundingClientRect();
      if (effective !== 0 && r.width > 0 && r.height > 0) continue;
      // Confirm it really is reachable rather than inferring it.
      const before = document.activeElement;
      el.focus();
      const took = document.activeElement === el;
      (before as HTMLElement | null)?.focus?.();
      if (took) {
        out.push(
          `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${(el.getAttribute('class') ?? '').trim()}` +
            ` (opacity ${effective}, ${Math.round(r.width)}x${Math.round(r.height)})`
        );
      }
    }
    return Array.from(new Set(out));
  });
  expect(bad, `focusable elements that paint nothing in state: ${label}`).toEqual([]);
}

/**
 * When `A11Y_COLLECT` is set, `scan` records failures instead of throwing.
 *
 * A strict gate reports the first failing assertion in the first failing state
 * and stops, so a page with defects in several states needs one full run per
 * defect to enumerate them. The collection pass turns that into a single run.
 * It is a debugging aid only: `A11Y_COLLECT` is never set in CI, and a run
 * with it set prints every finding as it happens and then fails at the end, so
 * a green collection run cannot be mistaken for a green gate.
 */
const COLLECTING = !!process.env.A11Y_COLLECT;
const collected: string[] = [];

function record(entry: string): void {
  collected.push(entry);
  // Printed as it happens, not only at the end: a hard assertion later in the
  // drive would otherwise abort the test before anything collected so far was
  // ever shown.
  console.log(`\n[A11Y_COLLECT #${collected.length}] ${entry}`);
}

export function softExpect(actual: unknown, message: string, expected: unknown): void {
  if (!COLLECTING) {
    expect(actual, message).toEqual(expected);
    return;
  }
  try {
    expect(actual, message).toEqual(expected);
  } catch {
    record(`${message}\n  ${JSON.stringify(actual, null, 2)}`);
  }
}

/**
 * Fail the test if the collection pass recorded anything. Without this a
 * collection run would end green, and a green collection run is
 * indistinguishable from a green gate — which is the exact confusion the whole
 * exercise exists to remove.
 */
export function reportCollected(): void {
  if (!COLLECTING) return;
  expect(collected, `A11Y_COLLECT recorded ${collected.length} failure(s)`).toEqual([]);
}

async function soft(fn: () => Promise<void>): Promise<void> {
  if (!COLLECTING) return fn();
  try {
    await fn();
  } catch (e) {
    // Generous, not 900: a truncated oracle dump is how a second and third
    // finding in the same state get missed on a collection pass.
    record(String(e).slice(0, 6000));
  }
}

/**
 * WCAG 1.4.11 and generated content, ratcheted against a per-repo baseline.
 *
 * Neither class has ANY other oracle: axe has no rule for non-text contrast,
 * and the arithmetic text walk cannot reach a control's boundary or a
 * `::before` glyph, because a pseudo-element is not an element and owns no
 * text node.
 *
 * IT IS CALLED FROM `scan()`, deliberately and not by accident. Fleet-wide
 * this oracle had been called from inside a soft wrapper AFTER its
 * `if (!COLLECTING) return` guard — so in a strict run, which is every run in
 * CI and every run anyone reads as a pass, the guard returned first and
 * `nontext.ts` never executed at all. Thirteen repos certified themselves
 * clean on an oracle that had never looked. Calling it here means it runs at
 * every driven state, including `:hover`, and this repo's baseline was
 * captured by that live path.
 *
 * A check that merely logs is not a gate, so it ratchets: anything NOT in the
 * baseline fails, anything in the baseline that got WORSE fails, and anything
 * in the baseline that has been FIXED fails until its entry is deleted. That
 * last rule is what stops the allowlist becoming a permanent exemption.
 */
const nonTextSeen = new Set<string>();

export async function expectNoNewNonTextFailures(page: Page, label: string): Promise<void> {
  const found = await auditNonText(page);
  // Capture mode: emit every finding and assert nothing, so a baseline can be
  // generated by the SAME path that checks it.
  if (process.env.NT_BASELINE_CAPTURE) {
    for (const f of found) {
      console.log(`NTCAP|${f.kind}|${f.selector}|${f.ratio}|${f.required}|${/POSITIONED/.test(f.detail)}`);
    }
    return;
  }
  const problems: string[] = [];
  for (const f of found) {
    const key = `${f.kind}|${f.selector}`;
    nonTextSeen.add(key);
    const base = NONTEXT_BASELINE[key];
    if (!base) {
      problems.push(`NEW ${f.ratio}:1 (needs ${f.required}:1) [${f.kind}] ${f.selector} — ${f.detail}`);
    } else if (f.ratio < base.ratio - 0.01) {
      problems.push(`WORSE ${f.selector}: ${f.ratio}:1, baseline recorded ${base.ratio}:1`);
    }
  }
  expect(problems, `new or worsened non-text contrast in state: ${label}`).toEqual([]);
}

/**
 * Fail if a baselined finding never appeared during the whole drive.
 *
 * It has either been fixed — in which case delete the entry, which is the
 * point — or the drive stopped reaching the state that shows it, which is a
 * coverage regression worth knowing about. Call once, after `driveAllStates`.
 */
export function expectBaselineNotStale(): void {
  const unseen = Object.keys(NONTEXT_BASELINE).filter((k) => !nonTextSeen.has(k));
  expect(
    unseen,
    'baselined non-text findings that no longer appear — delete them from nontext-baseline.ts (or restore the drive state that showed them)'
  ).toEqual([]);
}

/**
 * Scan the page as it currently stands.
 *
 * Nine assertions, because axe's `violations` array alone is not a complete
 * oracle:
 *
 *  - reduced-motion end state — see `expectNotBlank`.
 *  - `violations` — the usual WCAG A/AA rule failures, plus four landmark
 *    best-practice rules `withTags` does not run on its own.
 *  - `incomplete` — axe's "could not decide" bucket, which never reaches the
 *    violations array. The one rule id allowed to remain incomplete is
 *    `color-contrast`, and only because the next assertion computes those
 *    ratios arithmetically — which matters here because the surfaces carrying
 *    this lab's meaning are fills axe cannot resolve: the alarm-tinted
 *    `color-mix()` row fill on the wrong fixture and the out-of-range boundary
 *    rows, `.btn-primary:hover`, and every accent surface, which resolves
 *    through the `var(--accent, #35d6bb)` chain, now carrying the centrally
 *    assigned `#ffb84d`. Everything else in that bucket is a
 *    real result axe simply could not finish — including
 *    `aria-prohibited-attr`, which is where an `aria-label` on a role-less
 *    element hides. This page leans on getting that right: each vector's
 *    `.vec-inputs` wrapper pairs its label with `role="group"` via
 *    `aria-labelledby`, and every table scroller is a `role="region"` with an
 *    `aria-label`. Drop any of those roles and the label is silently
 *    discarded.
 *  - arithmetic contrast — composite-aware WCAG 1.4.3 over every text node.
 *  - the same walk over `aria-hidden` content with the exemption lifted —
 *    SC 1.4.3 is about what a reader SEES; see `contrast.ts` for what this
 *    lab hides and why it is measured anyway.
 *  - non-text contrast and generated content — SC 1.4.11, ratcheted; see
 *    `expectNoNewNonTextFailures`. This is the only oracle that judges a
 *    control's boundary against the surface OUTSIDE it.
 *  - keyboard reachability of scrolling regions — WCAG 2.1.1.
 *  - no focusable element that paints nothing — WCAG 2.4.3/2.4.7.
 *  - reflow — WCAG 1.4.10, which axe has no rule for at all.
 */
export async function scan(page: Page, label: string): Promise<void> {
  await settle(page);
  await expectNotBlank(page, label);
  // TWO axe runs, deliberately, and this is not a style choice.
  //
  // `AxeBuilder.withTags()` and `AxeBuilder.withRules()` both write the same
  // `options.runOnly` field, so the second call SILENTLY REPLACES the first —
  // the axe-core/playwright source says so in as many words on `withRules`
  // ("Cannot be used with AxeBuilder#withTags"). Chained as
  // `.withTags(TAGS).withRules([...4 landmark rules])`, axe runs those FOUR
  // best-practice rules and NOT ONE WCAG RULE, while a green result reads
  // exactly like a full A/AA pass. For scale, `withTags(TAGS)` selects 69 of
  // axe-core 4.12's 105 rule definitions; the chained form executes 4.
  //
  // The landmark four are still wanted because they are best-practice rather
  // than WCAG-tagged, so `withTags` alone does not reach them — and this page
  // has the shape they catch: a sticky `<header role="banner">` above a
  // `<div id="app">` holding an `<aside class="cl-hero-why">`, two `<nav>`s
  // (the shared actions and the tablist wrapper), one `<main>` and a footer.
  const wcag = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const landmarks = await new AxeBuilder({ page })
    .withRules([
      'landmark-no-duplicate-banner',
      'landmark-unique',
      'landmark-one-main',
      'landmark-complementary-is-top-level',
    ])
    .analyze();
  const results = {
    violations: [...wcag.violations, ...landmarks.violations],
    incomplete: [...wcag.incomplete, ...landmarks.incomplete],
  };

  const violations = results.violations.map((v) => ({
    state: label,
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 8),
  }));
  softExpect(violations, `axe violations in state: ${label}`, []);

  // The `incomplete` bucket is asserted, not skimmed. `aria-prohibited-attr`
  // and `aria-required-children` appear ONLY here — never in `violations` — so
  // a gate that ignores this bucket cannot see either. Only `color-contrast`
  // is allowed to remain, and only because the arithmetic walk below judges
  // those ratios for real; no other rule is filtered out.
  const unexplainedIncomplete = results.incomplete
    .filter((v) => v.id !== 'color-contrast')
    .map((v) => ({
      state: label,
      id: v.id,
      nodes: v.nodes.map((n) => n.target.join(' ')).slice(0, 8),
    }));
  softExpect(unexplainedIncomplete, `axe incomplete results in state: ${label}`, []);

  const contrast = Array.from(new Set(formatContrastFailures(await auditContrast(page))));
  softExpect(contrast, `measured contrast failures in state: ${label}`, []);

  // The aria-hidden walk, exemption lifted — axe skips this text entirely and
  // the default walk honours the same boundary, so this second call is the
  // ONLY thing that ever measures it. See `contrast.ts` for the inventory.
  const hiddenContrast = Array.from(
    new Set(
      formatContrastFailures(
        await auditContrast(page, '[aria-hidden="true"], [aria-hidden="true"] *', true)
      )
    )
  );
  softExpect(hiddenContrast, `measured aria-hidden contrast failures in state: ${label}`, []);

  // axe's `label` rule accepts a bare `placeholder` as an accessible name, so a
  // deleted label can leave this gate green. See `control-names.ts`.
  const unnamed = formatControlNameFailures(await auditControlNames(page));
  softExpect(unnamed, `form controls named only by placeholder/title in state: ${label}`, []);

  await soft(() => expectNoNewNonTextFailures(page, label));
  await soft(() => expectScrollersReachable(page, label));
  await soft(() => expectNoInvisibleFocusTargets(page, label));
  await soft(() => expectNoHorizontalOverflow(page, label));
}

// ── The drive ───────────────────────────────────────────────────────────────

/** Switch to a tab by clicking it, and prove the switch happened. */
async function openTab(page: Page, name: RegExp, panelId: string): Promise<void> {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(panelId)).toBeVisible();
  await expect(page.locator(panelId)).not.toBeEmpty();
}

/**
 * Drive the lab through every state it teaches, scanning each one.
 *
 *  - EVERY STAGE IS RENDERED LAZILY, so a stage never activated is a panel
 *    never in the DOM. Each of the five is activated through its real tab
 *    button and scanned in its own driven states.
 *
 *  - THE STAGED DECRYPT IS A STATE MACHINE, and each of its four states paints
 *    something different: idle (nothing applied), applied (an opaque element
 *    and NO integer anywhere), searching (a live status), done (found, or an
 *    explicit refusal). A gate that only saw the finished state would never
 *    scan the two that carry the lesson.
 *
 *  - STAGE 3 PAINTS A DIFFERENT THING AT EVERY RANK, and stage 4 paints a
 *    refusal, an issuance warning, an override and a recovery. The alarm
 *    treatment exists nowhere else on the page.
 *
 *  - DISCLOSURES SHIP SHUT and are opened by clicking their summaries, so the
 *    audit trail inside them is scanned in the state a reader reaches.
 *
 *  - HOVER IS A STATE, AND IT PERSISTS AFTER A CLICK.
 *
 *  - NO FIXED TIMEOUTS. Every wait is on a real DOM completion signal.
 */
export async function driveAllStates(page: Page, theme: string): Promise<void> {
  const scanAt = (s: string): Promise<void> => scan(page, `${theme} / ${s}`);

  await scanAt('arrival: stage 1 computed, four stages unrendered');

  // ── The shared skip link, focused ───────────────────────────────────────
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press('Tab');
  await expect(page.locator('a.cl-skip-link')).toBeFocused();
  await scanAt('the shared skip link focused');

  // ── The scenario bar ────────────────────────────────────────────────────
  await page.locator('input[data-vec="x"][data-index="0"]').fill('-9');
  await page.locator('input[data-vec="x"][data-index="1"]').fill('-9');
  await page.locator('input[data-vec="y"][data-index="0"]').fill('9');
  await page.locator('input[data-vec="y"][data-index="1"]').fill('9');
  await expect(page.locator('[data-field="scenario-expected"]')).toHaveText('-153');
  await expect(page.locator('#panel-ask [data-field="analyst-answer"]')).toHaveText('-153');
  await scanAt('scenario: a negative answer, recovered on both sides');

  await page.locator('input[data-vec="x"][data-index="0"]').focus();
  await scanAt('scenario: a vector input focused');

  await page.locator('#n-select').selectOption('8');
  await expect(page.locator('input[data-vec="x"]')).toHaveCount(8);
  await scanAt('scenario: dimension at the cap, n = 8');

  await page.locator('#n-select').focus();
  await scanAt('scenario: the dimension select focused');

  await page.locator('#btn-reset').click();
  await expect(page.locator('[data-field="scenario-expected"]')).toHaveText('15');
  await expect(page.locator('input[data-vec="x"]')).toHaveCount(4);

  await openDisclosures(page, '#panel-ask', scanAt, '1');

  // ── Stage 2: the staged decrypt, state by state ─────────────────────────
  await openTab(page, /Decode the bounded/, '#panel-decode');
  await expect(page.locator('#panel-decode [data-field="decode-idle"]')).toHaveCount(1);
  await expect(page.locator('#panel-decode [data-field="element"]')).toHaveCount(0);
  await scanAt('2: idle — nothing applied, no element, no integer');

  await page.getByRole('button', { name: 'Apply functional key' }).click();
  await expect(page.locator('#panel-decode [data-field="element"]')).toHaveCount(1);
  await expect(page.locator('#panel-decode [data-verdict="search-staged"]')).toContainText(
    'NO INTEGER RECOVERED BY THIS SEARCH'
  );
  await expect(page.locator('#panel-decode .recovered-int')).toHaveCount(0);
  await scanAt('2: applied — an opaque element and NO integer anywhere');

  await page.getByRole('button', { name: 'Recover the integer' }).click();
  await expect(page.locator('#panel-decode [data-verdict="decrypt-exact"]')).toContainText(
    'EXPONENT RECOVERED EXACTLY'
  );
  await scanAt('2: done — the exponent recovered, with its operation count');

  // The cost chart is measured in a worker on boot; wait for the real result
  // rather than a timeout, then scan the chart and its slider marker.
  await expect(page.locator('#panel-decode [data-verdict="cost-law"]')).toHaveAttribute(
    'data-tone',
    'ok'
  );
  await expect(page.locator('#panel-decode svg')).toHaveCount(1);
  await scanAt('2: the measured cost chart');

  await page.locator('#bound-slider').fill('21');
  await expect(page.locator('#bound-readout')).toContainText('B = 2097152;');
  // Changing the bound invalidates the answer: the machine is back to idle.
  await expect(page.locator('#panel-decode [data-field="decode-idle"]')).toHaveCount(1);
  await scanAt('2: bound at the cap, the staged decrypt reset to idle');

  await page.locator('#bound-slider').focus();
  await scanAt('2: the bound slider focused');

  // The refusal branch: drop B under the answer and run the search for real.
  await page.locator('#bound-slider').fill('3');
  await expect(page.locator('#bound-readout')).toContainText('OUTSIDE that range');
  await page.getByRole('button', { name: 'Apply functional key' }).click();
  await page.getByRole('button', { name: 'Recover the integer' }).click();
  await expect(page.locator('#panel-decode [data-verdict="range-search"]')).toContainText(
    'SEARCH EXHAUSTED'
  );
  await expect(page.locator('#panel-decode .recovered-int')).toHaveCount(0);
  await scanAt('2: out of range — no integer rendered, only the exhausted-search verdict');

  await page.locator('#bound-slider').fill('10');
  await openDisclosures(page, '#panel-decode', scanAt, '2');

  // ── Stage 3: every rank ─────────────────────────────────────────────────
  await openTab(page, /Watch knowledge/, '#panel-accumulate');
  await expect(page.locator('#panel-accumulate [data-verdict="partial"]')).toContainText(
    '4 FREE DIMENSIONS REMAIN'
  );
  await scanAt('3: no keys — every x still possible');

  for (let k = 1; k <= 4; k++) {
    await page.locator('#panel-accumulate button[data-request-key]').first().click();
    await expect(page.locator('#panel-accumulate [data-verdict^="offer-"]')).toHaveCount(k);
    if (k < 4) {
      // Two generated candidates, both consistent, at every rank below n.
      await expect(page.locator('#panel-accumulate [data-verdict="two-candidates"]')).toHaveAttribute(
        'data-tone',
        'ok'
      );
      await expect(page.locator('#panel-accumulate [data-field="candidate-a"]')).toHaveCount(1);
      await expect(page.locator('#panel-accumulate [data-field="candidate-b"]')).toHaveCount(1);
    }
    await scanAt(`3: ${k} ${k === 1 ? 'key' : 'keys'} held — rank ${k}`);
  }
  await expect(page.locator('#panel-accumulate [data-verdict="reconstruct"]')).toContainText(
    'x RECOVERED EXACTLY'
  );
  await scanAt('3: full rank — the family collapses to one point');

  await page.getByRole('button', { name: 'Return all keys' }).click();
  await expect(page.locator('#panel-accumulate [data-verdict="partial"]')).toContainText(
    '4 FREE DIMENSIONS REMAIN'
  );
  await scanAt('3: keys returned');

  // ── Stage 4: refusal, the policy gate, the override, the recovery ───────
  await openTab(page, /Cross the authorization/, '#panel-cross');
  await expect(page.locator('#panel-cross [data-verdict="rank-refusal"]')).toContainText(
    'RANK 0 OF 4'
  );
  await scanAt('4: nothing issued');

  for (let i = 1; i <= 4; i++) {
    await page.locator('#panel-cross button[data-request-alone]').first().click();
    await expect(page.locator('#panel-cross [data-verdict^="alone-offer-"]')).toHaveCount(i);
  }
  await expect(page.locator('#panel-cross [data-verdict="rank-refusal"]')).toContainText(
    'RANK 2 OF 4 — RECOVERY REFUSED'
  );
  await expect(page.locator('#panel-cross .alarm-box')).toHaveCount(0);
  await scanAt('4: four dependent keys — rank 2, recovery refused');

  // Issue the one that still adds rank but does not complete a basis.
  await page.locator('#panel-cross button[data-request-alone]').first().click();
  await expect(page.locator('#panel-cross [data-verdict="policy-gate"]')).toContainText('HELD');
  await expect(page.locator('#panel-cross [data-field="completes-basis"]')).toHaveCount(1);
  await scanAt('4: the policy gate holding the key that would complete a basis');

  await page.getByRole('button', { name: 'Issue it anyway' }).click();
  await expect(page.locator('#panel-cross [data-verdict="policy-gate"]')).toContainText(
    'OVERRIDDEN'
  );
  await scanAt('4: override in force');

  await page.locator('#panel-cross button[data-request-alone]').first().click();
  await expect(page.locator('#panel-cross [data-verdict="master"]')).toContainText(
    'FORGED KEY DECRYPTS A FRESH CIPHERTEXT CORRECTLY'
  );
  await expect(page.locator('#panel-cross .alarm-box')).not.toHaveCount(0);
  await expect(page.locator('#panel-cross [data-field="not-claimed"]')).toContainText(
    'adaptively secure'
  );
  await scanAt('4: full rank — s recovered, the forged key works, alarm treatment painted');

  await openDisclosures(page, '#panel-cross', scanAt, '4');

  // ── Evidence ────────────────────────────────────────────────────────────
  await openTab(page, /Evidence/, '#panel-evidence');
  await expect(page.locator('#panel-evidence tr[data-row-state="fail"]')).toHaveCount(1);
  await expect(
    page.locator('#panel-evidence [data-verdict="wrong-fixture-detected"]')
  ).toContainText('REPORTED AS DISAGREEING');
  await expect(
    page.locator('#panel-evidence [data-verdict="negative-claim-verdict"]')
  ).toContainText('DECRYPTED — AND MODIFIED');
  await scanAt('evidence: fixtures, comparison, honesty and the negative claim');

  await openDisclosures(page, '#panel-evidence', scanAt, 'evidence');

  // ── Challenge: shared panel, one completed run and one fail-closed error ──
  await openTab(page, /Challenge/, '#panel-challenge');
  await expect(page.locator('#student-code')).toBeVisible();
  await scanAt('challenge: Python editor and fresh result region');

  await page.locator('#student-code').fill(`def recover(oracle) -> bytes:
    info = oracle.info()
    values = []
    for index in range(info["n"]):
        basis = [0] * info["n"]
        basis[index] = 1
        values.append(oracle.request(basis))
    return bytes(value & 0xff for value in values)
`);
  await page.locator('#student-trials').fill('10');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', {
    timeout: 240_000,
  });
  await scanAt('challenge: exact recovery result');

  await page.locator('#student-code').fill('def recover(oracle) -> bytes:\n    return (bytes(2), bytes(2))\n');
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', {
    timeout: 240_000,
  });
  await scanAt('challenge: wrong return type fails closed');

  // ── Pager and hover/focus states ────────────────────────────────────────
  await page.getByRole('button', { name: /^←/ }).click();
  await expect(page.getByRole('tab', { name: /Evidence/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await scanAt('the pager moving back a stage');

  await page.locator('a.cl-btn').first().hover();
  await scanAt('the shared bar GitHub control hovered');

  await page.getByRole('tab', { name: /Evidence/ }).hover();
  await scanAt('an unselected tab hovered');

  await page.getByRole('tab', { name: /Cross the authorization/ }).hover();
  await scanAt('the selected tab hovered');

  await page.getByRole('tab', { name: /Cross the authorization/ }).focus();
  await scanAt('the selected tab focused');

  await openTab(page, /Ask one question/, '#panel-ask');
  await page.getByRole('button', { name: /^Next/ }).or(page.locator('#btn-next')).first().focus();
  await scanAt('the pager Next button focused');
}

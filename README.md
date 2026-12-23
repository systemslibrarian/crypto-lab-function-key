# Function Key

**Inner-product functional encryption · DDH (ABDP15) · ristretto255**

Ordinary decryption releases the message. A functional key releases only `<x, y>` — until
enough keys add up to the whole message.

## What It Is

An interactive, browser-only lab for **inner-product functional encryption (IPFE)** built on the
scheme from Abdalla, Bourse, De Caro and Pointcheval, *Simple Functional Encryption Schemes for
Inner Products* (PKC 2015; [ePrint 2015/017](https://eprint.iacr.org/2015/017)), **Construction
3.1** — the DDH-based construction, implemented here over **ristretto255**
([RFC 9496](https://www.rfc-editor.org/rfc/rfc9496.html)).

The final **Challenge** runs student-written Python against a fresh encrypted vector and measures
whether four authorized functional outputs recover its four signed coordinates exactly.

Functional encryption adds a middle setting between "you hold the key and see everything" and
"you don't and see nothing": the authority can issue a key that answers exactly one question
about the encrypted data. Here that question is a weighted sum. Encrypt a vector `x`; a key for
the weight vector `y` returns `<x, y>` and the information that answer logically implies, including its scalar multiples.

The primitives, all real and all implemented in this repo:

- **Setup / KeyDer / Encrypt / Decrypt** — ABDP15 Construction 3.1 verbatim in structure.
  `s ← Z_ℓⁿ`; `mpk = (h_i = g^{s_i})`; `sk_y = <s, y> mod ℓ`; `ct₀ = g^r`, `ct_i = h_i^r · g^{x_i}`;
  decryption is `∏ ct_i^{y_i} / ct₀^{sk_y} = g^{<x,y>}` followed by a discrete log.
- **Baby-step giant-step** over a *symmetric* range `[−B, B]`, with counters for high-level group calls
  (two scalar multiplications, one addition and one negation for setup, then loop additions). This is what makes the scheme's honest limitation measurable rather than described.
- **Exact linear algebra** — BigInt rationals over ℚ for reconstructing `x`, and elimination
  mod ℓ for recovering the master secret. No floating point anywhere.

**Security model:** ABDP15 Theorem 3.2 proves the scheme **selectively** IND-FE-CPA secure under
DDH. That is *selective*, not adaptive (adaptive security for this functionality comes from
ALS16 and ABCP16, neither of which is built here),
and **CPA only** — the ciphertext is additively malleable, which this lab demonstrates rather
than mentions.

**One packaging note, stated rather than implied:** the paper's `mpk` is `(h_i)` alone, with `g`
arriving in the public parameters from `GroupGen`. This lab carries `g` inside its
`MasterPublicKey` for convenience. That is a packaging choice, not a deviation, and the paper
does not write it that way.

**Not production cryptography.** This is a teaching demo. Key material is per-session and in
memory; nothing is persisted and there is no backend.

## The four stages

The page is a guided argument, not a set of peer tabs. Four stages carry it in order, each with a
next action; everything that exists to be *checked* rather than read lives in a fifth **Evidence**
area. Every stage has its own URL hash, so any point in the argument can be linked to, and browser
back/forward move between them.

A persistent **scenario bar** sits directly under the hero — the vectors, the dimension, the search
bound, Encrypt again, Reset — so the first interactive thing on the page is the thing the lab is
about, and no stage depends on a control hidden in another one.

1. **Ask one question** — the same ciphertext read two ways. The authority derives a key for each
   basis vector `e_i` and decrypts with it, because `<x, e_i> = x_i`; the analyst holds one key and
   gets one weighted sum. Both columns are executed. The point is the symmetry: *"the authority can
   read everything"* and *"n independent keys read everything"* are the same mechanism run by
   different people.
2. **Decode the bounded answer** — two presses, not one. *Apply functional key* computes the
   group element `g^{<x,y>}`. **The bounded discrete log remains part of decryption**; the
   scenario bar separately displays the expected answer computed from the entered plaintext.
   *Recover the integer* starts a baby-step giant-step search in a Web Worker and reports what it
   found, or that it found nothing, with the operation count that got there. The cost chart plots
   searches that actually ran, with a marker for the bound the slider is on.
3. **Watch knowledge accumulate** — request functional keys in any order and watch the issued
   vectors stack up as rows of a matrix `Y`, each row labelled with whether it raised the rank or
   added an equation already implied. Below full rank the page shows **two different vectors, both
   consistent with every answer received**, generated from the current solution set. At full rank
   the family collapses to a point and the reconstruction is named. This panel lifts its small-integer equations to the rationals. Over a finite field of size q, a consistent rank-d system in n coordinates has q^(n−d) solutions. The information learned is d log₂(q) bits for a uniform input vector; a known coordinate can add zero bits even when the measurement has rank one. [Worked example modulo five](https://crypto-lab.systemslibrarian.dev/learn/student-corrections/#function-key).
4. **Cross the authorization line** — no ciphertext at all until the last step. You are the
   authority: each pending request shows what it would do to the rank, and the one that *completes a
   basis* is blocked behind an explicit override, because issuing it hands over the master secret.
   Cross that line and a key for a vector you never approved decrypts a freshly created ciphertext
   correctly.

**Evidence** — the seeded fixtures (including one that is wrong on purpose), the ABE/IPFE/FHE
comparison, the honesty panel, and the negative claim with its exhibit.

**Challenge** — write `recover(oracle) -> bytes` in Python. Each fresh game encrypts a uniformly
sampled four-coordinate vector (coordinates from −9 through 9, drawn with `crypto.getRandomValues`)
with fresh ABDP15 setup and encryption randomness. The program may call `info()` once and
`request(y)` four times, each `y` a list of four integers from −9 through 9; each answer is produced
by the real KeyDer/Decrypt path and its bounded discrete log. The program returns four bytes, one
per coordinate (`c & 0xFF`), and wins when they are exactly the encrypted vector and agree with every
answer it was given. An invalid `y`, a fifth request, a second `info()` call or a wrong return type
ends the game as an error, never a win. Predicted results: four basis queries recover every game;
the control that sends the same key four times wins only when all four coordinates are equal
(`19^-3` per game); a guess with no request wins with probability `19^-4`. That is authorized
functionality revealing the input, not a break of the selective-security theorem; the fix is the
issuance rule of stage 4, which refuses the key that completes a basis.

The visible **Further reading** section after the exhibits pins eight sources and names the
stages each one supports: ABDP15 and a study of its practical security from the same proceedings,
the ALS16 and ABCP16 adaptive-security follow-ups, the Boneh–Sahai–Waters FE definitions,
Pollard’s interval discrete-log method, RFC 9496 for ristretto255, and a chosen-ciphertext-secure
inner-product construction from projective hash functions.

## When to Use It

**Use it to:**

- Understand what "a key for a function" actually buys, by running one.
- See why DDH-based IPFE is restricted to *small* outputs — and what that restriction costs, in
  group operations, on a curve.
- Understand the difference between a scheme being broken and a scheme being **over-authorized**.
  This is the lab's central point and the one most often gotten wrong.
- Reason about key-issuance policy: the authority decides, one key at a time, how much of the
  plaintext it has already given away.

**Do NOT use it to:**

- **Protect anything.** Not production crypto. No CCA security, no integrity, no key management,
  no constant-time guarantees.
- **Conclude that IPFE is insecure.** Full reconstruction from `n` independent keys is the
  functionality delivering what was authorized. ABDP15 still holds; see below.
- **Estimate real-world performance.** The parameter caps here (`n ≤ 8`, entries in `[−9, 9]`,
  `B ≤ 2²¹`) exist to keep an in-browser discrete log interactive.

## Live Demo

**<https://systemslibrarian.github.io/crypto-lab-function-key/>**

Edit `x` and `y` in the bar at the top and watch the released number track the weighted sum. In
stage 2, press *Apply functional key* to compute the group element, then recover its exponent to
complete decryption. Drag the bound below the current answer and watch the search refuse rather
than return something wrong. Then issue keys one at a time in stages 3 and 4 and watch what "only
one question" adds up to — and decide, as the authority, whether to issue the one that ends it. The reset button clears the exercise; it cannot revoke keys already copied
or erase a master secret already recovered.

## What Can Go Wrong

**The two honest limits of the construction**, both executable on the page:

1. **The discrete-log bottleneck.** Decryption yields `g^{<x,y>}`; recovering the integer is a
   discrete log, tractable only because the answer is known to be small. Push the answer outside
   the bound and the search **reports failure**. This integer reading relies on the
   lab's small input caps: group elements encode exponents modulo ℓ and cannot distinguish
   arbitrary integers separated by ℓ. ALS16 is where
   that restriction goes, by two routes rather than one: its **LWE**-based schemes evaluate inner
   products **modulo a prime `p`**, and its abstract draws the contrast with this construction in
   those words — ABDP15 is "restricted to evaluations of integer inner products of short integer
   vectors"; and its **Paillier/DCR** solution evaluates them **modulo an RSA integer `N = pq`**.
   Neither is built here.

2. **The functionality itself leaks.** `n` linearly independent outputs *are* `x`. And since
   `sk_y = <s, y>`, `n` independent keys *are* the master secret `s`, with no ciphertext involved.

   **Neither breaks the scheme, and the reason is precise.** ABDP15's security game constrains key
   queries to vectors `y` with `<x₀, y> = <x₁, y>`. If `n` independent such queries are allowed,
   then `x₁ − x₀` is orthogonal to a basis, so `x₀ = x₁` — there is no pair of distinct messages
   left to distinguish, and the game is vacuous at that point rather than lost. The limit is in
   **what was authorized**, not in the proof. What this does *not* say: it is not an argument that
   ABDP15 is adaptively secure. Its own constructions are proved only against selective
   adversaries — ALS16's abstract says so in those words — and adaptive security for this
   functionality arrived in 2016 from two directions, ALS16 and ABCP16 (the ABDP15 authors' own
   follow-up), both of which give NEW constructions rather than re-proving this one. So the scope
   is exact: this scheme is not proven adaptively secure, and adaptively secure IPFE under the
   same assumptions is not an open problem. Nor is any of it an argument that collusion is
   harmless in a deployment — an authority that issues `n` independent keys has given away `s`,
   which is a key-management fact no proof can help with.

**The negative claim**, with a reachable state in which every check the page performs reports
success and the property is violated anyway:

> **ABDP15 ciphertexts are additively malleable: this scheme gives no integrity, so anyone can
> turn a ciphertext of `x` into a valid ciphertext of `x + x′` without any key, and decryption
> cannot tell.**

Multiply two ciphertexts componentwise — no key required — and the product is a well-formed
encryption of the sum under randomness `r + r′`. Decryption succeeds, the answer is
arithmetically correct, and no check fails, because **there is no integrity check here to fail.**
The absence of a failure code is the exhibit. ABDP15 claims CPA security and nothing more;
inventing an error code to look thorough would teach the opposite of the lesson.

**A subtler one, worth knowing:** with *exactly* `n` independent keys the system is square and
invertible, so **every** output vector is consistent with exactly one `x`. A corrupted output
therefore moves the recovered `x` silently rather than producing a contradiction — and in the
lab's own fixture the wrong answer is still integral, so integrality is not a reliable tell.
Detecting corruption needs redundancy: more than `n` observations. Both cases are pinned in
`src/crypto/attacks.test.ts`.

**And one about the tests themselves.** Exhibit 6 ships a fixture that is **wrong on purpose** —
it claims 16 where its own `x` and `y` give 15 — rendered as a row like any other and asserted to
be reported as failing. A table that has only ever been seen agreeing is not evidence: if every
row passed, a change forcing the comparison always-true would look identical from the page. Do
not "fix" that row.

## Real-World Usage

IPFE is a restricted functional-encryption family with comparatively simple constructions.
General-function FE covers a wider range of security models and assumptions, which this lab does not implement. Inner products alone cover a lot of what data-sharing requests
actually ask for: weighted averages, subtotals, scores, linear regression coefficients, descriptive
statistics over records you are not permitted to read. ABDP15 names descriptive statistics as the
motivating case.

The FENTEC project's [GoFE](https://github.com/fentec-project/gofe) and
[CiFEr](https://github.com/fentec-project/CiFEr) libraries implement this scheme and its relatives
for real use. Where you see IPFE in production-adjacent settings it is generally as a building
block for privacy-preserving analytics or as the linear layer under a larger protocol, and the
small-output restriction is handled by choosing a Paillier- or LWE-based variant rather than by
searching harder.

The lesson that transfers regardless of scheme is the key-issuance one. Functional encryption
moves the security question from "who can decrypt" to "which functions have I already authorized,
and what do they span". That is a question about linear algebra over your issued keys, and it has
an exact answer — which exhibits 4 and 5 compute.

## How to Run Locally

```bash
npm install
npm run dev          # serve with hot reload
```

Then:

```bash
npm test             # unit tests + KATs (Vitest)
npm run build        # tsc --noEmit && vite build
npm run test:a11y    # axe WCAG 2.1 A/AA gate against the production build
npm run test:claims  # the claims suite -- does the page tell the truth
npm run test:e2e     # functional flows, desktop + mobile viewport
npm run test:e2e:all # everything Playwright runs
npm run test:challenge           # Python runtime, exact recovery, reading, axe
npm run test:challenge-mutations # 21 production-artifact Challenge mutations
python3 -m unittest discover -s python/tests
node scripts/make-og.mjs   # regenerate public/og.png (uses the installed Chromium)
```

The Playwright suites build first and then serve `dist/` on **port 4683** — a port checked against
every sibling lab in the fleet and against the catalog's own port registry. `vite preview` only
serves what is already in `dist/`, so the build is in front of the server deliberately: without it
a failing build leaves the previous good bundle in place and the whole suite passes green against
source that no longer compiles.

The downloadable `python/` kit needs Python 3.10 or newer and nothing else. It contains the
mirrored game (`oracle.py`: the page's limits, checks, error order and messages), a game runner
that runs the student's program in a separate Python process with only `info` and `request` (as on
the page, the first broken rule ends the game even when the program catches the error, and a game
may take 4 seconds), the shared fixture, the starter, the worked solution and 26 unit tests, which
`npm test` also runs (`src/python-kit.test.ts`). Run
`python3 python/run_game.py python/solutions/basis_recovery.py --trials 10` to reproduce the
browser contract locally.

## Further Reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Cross the authorization line, Ask one question, Decode the bounded answer, Watch knowledge accumulate, Challenge.** Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Simple Functional Encryption Schemes for Inner Products,” Lecture Notes in Computer Science, 2015, pp. 733–751. [doi:10.1007/978-3-662-46447-2_33](https://doi.org/10.1007/978-3-662-46447-2_33). Cross the authorization line: The construction makes each functional key a linear equation in the master secret, so a basis of keys determines that secret. Ask one question: The DDH-based construction defines the inner-product scheme and the one-functional-key answer shown in this stage. Decode the bounded answer: The decryption equation first yields a group element and then requires a bounded discrete-log recovery of the integer answer. Watch knowledge accumulate: The selective game restricts requested functions to equal outputs on both challenge messages; independent outputs can still determine the message. Challenge: The construction and its correctness equation show that decrypting with the key for y gives exactly the inner product of x and y: the one number that each request returns here.
- **Watch knowledge accumulate, Challenge.** Shashank Agrawal, Shweta Agrawal, Saikrishna Badrinarayanan, Abishek Kumarasubramanian, Manoj Prabhakaran and Amit Sahai, “On the Practical Security of Inner Product Functional Encryption,” Lecture Notes in Computer Science, 2015, pp. 777–798. [doi:10.1007/978-3-662-46447-2_35](https://doi.org/10.1007/978-3-662-46447-2_35). Watch knowledge accumulate: A study of how secure inner-product functional encryption is in practice, as its title says, from the same proceedings as the construction; read it beside this stage, where each issued key’s answer narrows the set of plaintexts still consistent with what was released. Challenge: Your program is the simplest case of that question: four independent authorized answers recover the whole encrypted vector.
- **Cross the authorization line.** Shweta Agrawal, Benoît Libert and Damien Stehlé, “Fully Secure Functional Encryption for Inner Products, from Standard Assumptions,” Lecture Notes in Computer Science, 2016, pp. 333–362. [doi:10.1007/978-3-662-53015-3_12](https://doi.org/10.1007/978-3-662-53015-3_12). Cross the authorization line: The later constructions provide adaptive security without turning this selective construction into an adaptive one.
- **Cross the authorization line.** Michel Abdalla, Florian Bourse, Angelo De Caro and David Pointcheval, “Better Security for Functional Encryption for Inner Product Evaluations,” IACR Cryptology ePrint Archive, Report 2016/011, 2016. [Official source (no DOI)](https://eprint.iacr.org/2016/011). Cross the authorization line: The original authors’ follow-up gives generic adaptive constructions under several assumptions; it replaces rather than re-proves this construction.
- **Ask one question, Watch knowledge accumulate, Challenge.** Dan Boneh, Amit Sahai and Brent Waters, “Functional Encryption: Definitions and Challenges,” Lecture Notes in Computer Science, 2011, pp. 253–273. [doi:10.1007/978-3-642-19571-6_16](https://doi.org/10.1007/978-3-642-19571-6_16). Ask one question: The security definitions distinguish permitted function outputs from information the scheme is meant to hide. Watch knowledge accumulate: The general framework explains why the released functions, rather than an informal one-answer slogan, define what is authorized. Challenge: Their definition: a functional key lets its holder learn one function of the encrypted data and nothing else. So recovering x from four answers uses the keys as issued; it does not break the scheme.
- **Decode the bounded answer.** John M. Pollard, “Monte Carlo Methods for Index Computation (mod p),” Mathematics of Computation, vol. 32, no. 143, 1978, pp. 918–924. [doi:10.1090/s0025-5718-1978-0491431-9](https://doi.org/10.1090/s0025-5718-1978-0491431-9). Decode the bounded answer: Pollard’s second method, which he describes as catching kangaroos, computes a discrete logarithm modulo a prime that is known to lie in an interval of width W in about the square root of W operations, though without complete certainty of success: the square-root cost this stage measures for baby-step giant-step.
- **Decode the bounded answer, Evidence.** H. de Valence, J. Grigg, M. Hamburg, I. Lovecruft, G. Tankersley and F. Valsorda, “The ristretto255 and decaf448 Groups,” RFC 9496, 2023. [doi:10.17487/RFC9496](https://doi.org/10.17487/RFC9496). Decode the bounded answer: Appendix A supplies the concrete group encodings and vectors that pin the lab’s ristretto255 arithmetic. Evidence: Use the published encoding and map vectors to audit the concrete group layer separately from the locally derived IPFE fixtures.
- **Evidence.** Fabrice Benhamouda, Florian Bourse and Helger Lipmaa, “CCA-Secure Inner-Product Functional Encryption from Projective Hash Functions,” Lecture Notes in Computer Science, 2017, pp. 36–66. [doi:10.1007/978-3-662-54388-7_2](https://doi.org/10.1007/978-3-662-54388-7_2). Evidence: An inner-product functional encryption scheme secure against chosen-ciphertext attacks, built from projective hash functions, as its title says; read it after the negative claim here, where this lab’s chosen-plaintext-secure scheme lets anyone combine two ciphertexts into a valid ciphertext of their sum while no check fails.

<!-- END GENERATED FURTHER READING -->

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [ElGamal Plain](https://systemslibrarian.github.io/crypto-lab-elgamal-plain/)
- [Attribute Gate](https://systemslibrarian.github.io/crypto-lab-attribute-gate/)
- [Paillier Gate](https://systemslibrarian.github.io/crypto-lab-paillier-gate/)
- [Curve Lens](https://systemslibrarian.github.io/crypto-lab-curve-lens/)
- [FHE Arena](https://systemslibrarian.github.io/crypto-lab-fhe-arena/)
- [CKKS Lab](https://systemslibrarian.github.io/crypto-lab-ckks-lab/)

<!-- END GENERATED RELATED DEMOS -->

## Build & Verify

**Gates are run before any lab code is written on top of a dependency**, and both are pinned as
tests so they keep holding.

**Gate 1 — the group library.** `@noble/curves` 2.4.0 is checked against
**[RFC 9496](https://www.rfc-editor.org/rfc/rfc9496.html) Appendix A**, fetched from the RFC
Editor (SHA-256 of the retrieved text `d875c6e703827da487eae8f0656fd25e4a278f1dcb0f06041669adad27c03ff3`)
and transcribed verbatim into `src/crypto/rfc9496-vectors.ts`:

| Appendix | What | Count | Result |
|---|---|---|---|
| A.1 | multiples of the generator, encode **and** decode directions | 16 | all reproduce |
| A.2 | encodings that MUST be rejected | 29 | all rejected; all 16 valid ones still accepted |
| A.3 | the Section 4.3.4 one-way map (`deriveToCurve`, **not** RFC 9380 `hashToCurve`) | 8 | all reproduce |

The 16 A.1 encodings were additionally corroborated against the independently pinned copy in
`crypto-lab-dkg-gate`. There are **no standardized IPFE test vectors**, so nothing in this repo is
labelled as one; the group layer is where a published vector exists, and that is where it is
pinned. FENTEC's GoFE/CiFEr were considered as a cross-check for the scheme layer and **skipped**:
they work over a different group, so matching their outputs would mean re-deriving them here,
which proves nothing.

**Gate 2 — the scheme.** Read from ABDP15 Construction 3.1 directly (ePrint 2015/017, SHA-256
`353f454857a5ef421ab7b17545b9657f5d192dc0a37f022cca7b71e916f84712`) rather than from memory, and
implemented to match its structure.

**The library chokepoint.** `src/crypto/ristretto.ts` is the only module that imports
`@noble/curves`, and it earns that with a **measured precondition** rather than a comment: the
library's `multiply()` throws on `0`, on negatives, and at or above the group order — all three of
which this lab produces on its ordinary path, since `y = 0` is an explicit edge case and vector
entries are signed. The chokepoint returns the identity and the correct inverse instead, and
`ristretto.test.ts` asserts *both halves*: the raw call throwing, **and** the chokepoint's answer
pinned to an A.1 encoding or reached by negation.

**Test counts:**

| Suite | Tests | Covers |
|---|---|---|
| `npm test` (Vitest) | **204** | RFC 9496 A.1/A.2/A.3 KATs, ABDP15 correctness, BSGS boundaries and cost law, exact rational and mod-ℓ algebra, reconstruction, master-secret recovery, Challenge contract, fresh randomness and reading pins, the Python kit's own tests, rank refusal, full-vector recovery by basis keys, and candidate generation across **all 15 key subsets and all 24 request orders** |
| `e2e/claims.spec.ts` | **34** | invariants 1–9 rendered on the page, by independent re-derivation; the staged-decrypt state machine and its stale-answer guard; the measured cost chart vs the closed form; every stage-3 request order; the issuance gate; §4.1d negative claim; `[hidden]` probe; URL/back-forward navigation; retirement and no-op guards |
| Challenge + reading browser specs | **6** | shared panel/order/release pins, lazy runtime and deep links; exact recovery and lifecycle; the one-key-four-times control and every broken rule's message; Challenge links landing below the sticky header; production axe scan; visible pinned Further reading order |
| `e2e/a11y.spec.ts` | **2** | the axe WCAG 2.1 A/AA gate across ~40 driven states — including every disclosure, opened by clicking its summary — at desktop and 380px |
| `e2e/flows.spec.ts` | **16 × 2** | one functional scenario per stage, plus a responsiveness budget at the maximum bound and a layout check at 390/768/1440px, at desktop and on a mobile viewport |

The Playwright suite runs on **one worker**, deliberately. The a11y gate is a measurement, and a
measurement taken under CPU contention is a different measurement: a first parallel run had the
gate fail against a page that passed in isolation seconds later. The same applies to the
responsiveness budget, which times main-thread tasks.

**KAT files:** `src/crypto/rfc9496-vectors.ts` (the published vectors),
`src/crypto/ristretto.test.ts` (the gate that drives them), `src/crypto/fixtures.ts` (the lab's own
seeded fixtures, including the deliberately wrong row).

**The accessibility gate** (`@axe-core/playwright`, WCAG 2.1 A/AA) scans the **production build**
across roughly thirty driven states — every exhibit, every rank in exhibits 4 and 5, the
out-of-range branch, the failing fixture row, hover and focus states — at desktop and at 380px, and
blocks the Pages deploy if any of it regresses. It is more than `violations`: it asserts axe's
`incomplete` bucket too, computes contrast arithmetically over composited backdrops (including the
chart's SVG text), and carries a ratcheted WCAG 1.4.11 non-text-contrast oracle whose baseline is
**empty**. Reduced motion is emulated before navigation and asserted in-page rather than injected,
so the lab's own `prefers-reduced-motion` block is exercised instead of bypassed.

**Two accessibility defects found and fixed during the build**, both in CSS the fleet template
prints and both WCAG 1.4.10 (Reflow) failures at 380px: the standard hero gives `.cl-hero-why` a
mobile full-width rule but gives `.cl-hero-main` none, and the standard hero's padded full-width
box assumes a `box-sizing: border-box` reset the template does not itself print. Both are fixed
here at the source — the second at the reset, so it cannot recur — and both are documented in
`src/styles.css` with the measurements. Neither is a local invention: siblings across the fleet
already carry the first fix, and `crypto-lab-schnorr-forge` (the gate reference lab) already
carries the second.

**Mutation-tested (§4.1c).** Each rendered verdict has a source mutation that turns it red with the
build still succeeding and the bundle hash moving — **17 mutations, 17 bite**, including one against
the a11y gate's own WCAG 1.4.11 oracle and one that reintroduces each of the defects listed below.
See [`MUTATIONS.md`](MUTATIONS.md) for the log, and for the ones that had to be redesigned because
the first attempt proved nothing.

The Challenge has a separate Tier A ledger: **15 production mutations, 15 killed**, covering its
dimension and budgets, input validation, real bounded IPFE path, every recovery win condition,
return width and info schema. Each mutation changed the built artifact and failed its named owner;
the script then restored the exact source and artifact hash. Evidence is recorded in
`mutation-evidence-challenge.json`.

### Four defects found by review and fixed at the root

Recorded because the fixes are the interesting part, not the bugs:

1. **Stage 3 called a correct answer its own error.** The two candidate vectors were fixed in
   advance and only agreed with two particular keys, so **7 of the 15 possible key subsets**
   legitimately ruled the second one out — and the page reported that correct outcome as
   `CANDIDATE BOOKKEEPING IS WRONG`. The candidates are now *derived from the current solution set*
   (the particular solution, and that solution plus a null-space basis vector), so they are
   consistent by construction for any keys in any order. All 15 subsets and all 24 orders are
   enumerated in `attacks.test.ts`, and four distinct orders are driven through the real UI.
2. **Stage 1's authority column echoed its input.** It rendered the vector you typed under the
   label "x recovered" while the panel claimed the ciphertext had been opened two ways. It now runs
   `n` real basis-key decryptions — which is the only full decryption ABDP15 defines, and which is
   what makes the lab's central symmetry visible rather than asserted.
3. **The two-stage decryption was only DOM order.** Both the group element and the integer were
   produced in the same paint, so the central surprise was described rather than experienced. It is
   now a real state machine — idle / applied / searching / done — with the search in a Web Worker,
   a generation counter that discards any reply whose question has changed, and no integer rendered
   anywhere until the reader starts the search.
4. **The cost chart said "measured" and computed.** Its points came from the closed form, never
   from a run. They are now counters returned by searches that ran to completion against an
   out-of-range target, with the closed-form prediction shown beside them and asserted equal — two
   independent surfaces rather than one claim. The chart also marks the bound the slider is on.

A fifth, found by the gate rather than the review: **Reset wiped the measured cost curve** and
nothing re-measured it, leaving the chart stuck on "MEASURING" forever. The curve is a property of
the algorithm, not of the scenario, so Reset no longer touches it.

### On `--accent`, the favicon, and the catalog category

This repo deliberately **does not** set `--accent` on `:root`, declare a favicon, or assert a
catalog category. All three are assigned centrally so they can be judged against the rest of the
catalog — the accent against the four-colour rotation and the 4-, 2- and 1-column card layouts, and
the favicon emoji against a fleet where the obvious choice for this lab (a key) is already used by
four other labs.

The page is built to accept the assignment with no further edit: every accent surface reads
`var(--accent, #35d6bb)` through one `--accent-live` token, so defining `--accent` on `:root`
re-tints the whole page, and the fleet top bar already falls back to the same teal. The a11y gate
asserts `--accent` is undefined, so it is on the record that the measured contrast is the
fallback's; if the assigned colour is a dark hue, `.btn-primary` and the selected tab are the two
controls to re-measure, and the fix is to give them an explicit `--control-border` edge.

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

## Student accuracy review — 2026-11-24

The staged explanation follows ABDP15 Construction 3.1: computing the group element is the
first part of decryption, and recovering the integer is the remaining discrete-log step.
The scenario bar computes its expected answer from plaintext entered by the student.

Incomplete, fractional or out-of-range vector entries now retire the old computation and
remain editable instead of becoming an implicit zero or a silently truncated/clamped integer.
Cost measurements survive unrelated input edits. Worker failures show unavailable evidence,
settle outstanding searches and permit an explicitly labeled main-thread retry. The cost law
requires all eight distinct widths before displaying a verdict; empty or incomplete measurements
cannot receive an all-matched claim. The chart counts loop additions; per-search totals additionally
count four high-level setup calls, without claiming to count their internal field arithmetic.

Fresh random draws normally change ciphertext components; equality is still possible if
randomness repeats or a setup coordinate is zero. The reset in stage 4 clears the exercise
and makes no claim of cryptographic revocation.

<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Start here

This file is the operating contract. It is deliberately short on architecture detail: the
knowledge lives in `docs/`, and this file says which document wins and how to change code safely.

| Question                                           | Source of truth                                                            |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| What the product is, and what it refuses to become | `PROJECT_CONSTITUTION.md`, `docs/product/`                                 |
| Where code lives and what depends on what          | `PROJECT_MAP.md`, `docs/architecture/overview.md`                          |
| Why navigation, theme and restore behave this way  | `docs/architecture/navigation-and-lifecycle.md`                            |
| How a translation is produced and verified         | `docs/translation/` (translation prompts live only in `src/lib/translation/prompt.ts`; enrichment prompts live beside their parsers) |
| What must be true before calling work done         | `DEFINITION_OF_DONE.md`                                                    |
| How to test, build and release                     | `docs/quality/testing.md`, `docs/operations/development-and-release.md`    |
| Security boundaries and privacy claims             | `docs/security/privacy-and-threat-model.md`                                |
| Known debt and unverified areas                    | `docs/audits/technical-debt.md`                                            |

Authority order when documents disagree: **verified implementation and executable gates** →
approved decisions (`docs/architecture/decisions/`) → current specifications → this file →
historical notes and proposals. Reconcile the contradiction; never silently pick a side.

### Commands

```sh
npm ci
npm run dev              # http://localhost:8080
npm run verify           # typecheck + lint + tests + contrast
npm run check:docs       # documentation links and inventory
npm run build            # production Worker bundle + headers + PWA check
npm run preview          # serve the built Worker on Node
```

### Change workflow

1. Read the relevant document and the code path it names. Never document a capability before
   tracing its execution path.
2. Reproduce the defect, then fix its cause. Keep the smallest coherent change; no unrelated
   refactors, no new abstraction without a concrete justification.
3. Add or update a regression test. A bug fix without a test is unfinished.
4. Run the narrowest check that covers the change, then `npm run verify`. Run the build when
   routing, bundling, headers, the service worker or server code changed.
5. Update the documents whose **Scope** covers the change. If behaviour and documentation
   disagree, the implementation is evidence and the document must be corrected — unless the
   implementation is the defect, in which case fix it and record the decision.
6. Record new debt in `docs/audits/technical-debt.md`; never label unresolved work as fixed.

### Hard rules

- Never fabricate a test result, a measurement or an audit. Use the classifications in
  `docs/quality/testing.md` (VERIFIED / OBSERVED / SUSPECTED / NOT_VERIFIED).
- Never commit, print or document secret values. Provider keys are read only in server handlers.
- Never rewrite published Git history, force-push, or leave the connected branch broken.
- Preserve the product's meaning-first identity and the one-screen workflow.
- Preserve user data and device persistence; any migration must read old values through a
  validator and keep a rollback path.

- Everything read back from device storage goes through a validator (parsePrefs/parseSession/isResult/isPhrase/isEntry) mirroring the server input schema — corrupted or stale data must never reach the server or crash the UI.
- "Forget everything" goes through `clearDeviceData()` (`src/lib/clearData.ts`): it resets the history, phrasebook and translation-memory caches before removing `lingua.*` values — why: removing storage keys alone leaves a cleared translation answerable from RAM.
- Strict model selection: the request's `brain` field (default from DEFAULT_BRAIN in types.ts) is the **only** writer. There is no automatic second-model fallback, no cooldown rerouting and no cross-model review; all provider routing lives in engine.server.ts / translate-stream route. A selected model that is unavailable or refuses the request fails fast with a calm, retryable error and is never answered by the other model. The first meaningful input, a paste/share and any model or parameter change start a request with no artificial pause, and every foreground request is the full structured, verified stream — there is no provisional-then-settled second request. Why: the person chose a model and must get its own work immediately, not a delayed substitute.
- Stats are computed locally from the history archive (lingua.history.v1); no separate store — keeps one source of truth and old rows.
- Source-language sanity lives in `languageCheck.ts` (pure, local): a writing-system mismatch sends `source: "auto"` to the model and shows a dismissible hint; same-script mismatches only hint — why: a wrong pick must never mislead the model, and a false warning is worse than none.
- All spoken output goes through `src/lib/tts.ts` (device Web Speech, chunked, watchdog, kept utterance reference); UI never calls speechSynthesis directly — why: Android/Chrome drop speech silently without these guards.
- Cloud read-along uses the output audio clock mapped to cumulative PCM samples, excluding buffering gaps; request trimming preserves original text offsets and each UI playback is generation-guarded — why: highlights must follow audible content without early words or stale callbacks.
- Cloud speech uses `/api/speak` (Gemini PCM) or `/api/eleven-speak` (ElevenLabs timestamped PCM); keys are read only in handlers and text is never logged. Shared validated parsers, provider-isolated cache/circuit breakers, timing metadata and the gapless player live in `src/lib/voice`; all prefetch/playback goes through `tts.ts` with device fallback — why: early audio, accurate read-along where timestamps exist, no duplicate preparation or client secrets.
- Voice preferences migrate once to a versioned local store, preserving the device-voice choice and adopting the new cloud default otherwise — why: upgrades must retain validated settings without forcing offline users onto a paid service.
- There is **one public page**: `/about` carries the product explanation, the meaning-first philosophy, the data disclosure and the controls (`DataControls`, Android `ProviderKey`, `DiagnosticsPanel`). The translator's footer has exactly **one** quiet entry ("عن today" / "About today" / "Über today"), never two links with a separator. `/privacy` and `/arabic-german-translation` are **301 redirects** into `/about#privacy` and `/about#translation` so external links, bookmarks and search results keep working; `/about` is the only sitemap entry besides `/`, it is self-canonical, and the privacy copy is reviewed against the code before its date moves — why: the same reader was split between two doors, and a redirect is how a URL survives a merge. `tests/e2e/seo_navigation.py` guards the entry count, both redirects, the canonical and the three locales.
- Theme selection is validated centrally in theme.ts, restored before paint, and applied through global semantic tokens; renamed themes migrate to their replacements, system preference supplies an unset default — why: preserve saved choices, safe storage and no first-paint flash across routes.
- Dictation uses server-issued AssemblyAI temporary tokens and browser AudioWorklet PCM via useAssemblySpeech; turn-order replacement preserves intentional repetition, auto source omits language steering, and stop waits for the final turn — why: keep permanent credentials hidden and prevent dropped or duplicated words.
- Sentence Shadow (`src/lib/translation/shadow*.ts`, `useShadow.ts`): runs only on settled translations, the model quotes fragments and all offsets are re-anchored locally (unanchorable findings dropped), and applied fixes are a display overlay keyed to the exact model translation that also updates history/saved — why: a shadow must never point at nothing, never flicker while typing, and one apply path keeps Copy/voice/archive consistent.
- A visible translation has its own request key (`useTranslator.stale` / `settled`). Invalidate obsolete completions/retries before debounce, preserve only compatible append-only prefix paint, and reset length catch-up for deletion/replacement. A stale reading may remain visible but must never enable actions, enrichment, save/swap or session result persistence for a new draft. Switching the selected model clears the previous answer at once and starts a full request through the new model. Every foreground request is already the full structured reading: there is no pause-to-upgrade, and the first input of a draft is never made to wait for a typing pause.
- Raw paid-service requests share bounded JSON and same-origin checks in requestSafety.ts; translation admission is keyed by trusted proxy client address, with bounded process-local state — why: oversized inputs and one runaway client must not block unrelated users; deployment-wide bot protection still belongs at the hosting edge.
- Provider streams require their protocol completion event before being committed or cached; cancelling a response aborts its upstream request, and cloud feeds bound inactivity — why: truncated audio/text and disconnected consumers must not silently become successful results or hang forever.

- Every "the app responded" moment goes through the `feel` façade (`src/lib/feel/`): call sites name _what happened_ (`feel.confirm()`, `feel.arrive()`), never _how_. Whether that becomes vibration, a synthesised tone, both, or nothing is decided in one place from the person's settings and the device's limits — why: 15 call sites cannot each remember that sound is off, or that a reduced-motion device must stay still. Settings are read at call time, so a toggle applies to the next tap with no re-render. There are **no audio files**: every voice is built from one shared `AudioContext` created lazily inside a user gesture.
- Device translation memory (`src/lib/translation/memory.ts`) answers a sentence settled in an earlier session with zero requests. Only settled, verified results are stored — a salvaged plain-text answer never went through the structured `verify` path, so storing one would let an unchecked reading answer for that text forever. Bounded twice (120 rows _and_ 200 KB), 30-day TTL, validated on read, device-only. jsdom shares `localStorage` across tests in a file, so a test that exercises the network path must `memoryClear()` first or a previous test's sentence will answer for it.
- Three themes and only three (`dark` clay, `light` paper, `vivid` electric). The class on `<html>` _is_ the theme name, so `theme.ts` and `styles.css` share no mapping table that could drift. A new theme is a new CSS block plus a line in `THEMES` — and `scripts/check-contrast.mjs` will fail the build until all 17 pairs clear their ratio.
- `npm run check:contrast` is a CI gate, not a report. It reads the real tokens out of `styles.css`, follows `var()` indirection and composites translucent values over the surface they are drawn on. Text pairs need 4.5:1 with no exceptions; the focus indicator needs 3:1 and is **solid `--ring`, never a tint** — a 55% tint measured 2.06–2.55:1 and was invisible to a keyboard user. Hairline borders are reported, not gated, because in this design no border is the sole affordance for anything.
- View Transitions are shared by two movements that must not fight: navigation crosses over, the theme _spreads_ from the touch point and drives its own clip-path. `theme.ts` puts `html.theme-reveal` on the document for exactly the lifetime of the theme transition; while it is present the default root fade is suppressed. Adding a third View Transition means deciding which of the two it belongs to.
- Sheets are `lazy()` and closed on first paint, so they load on demand instead of sitting in the entry chunk. Their chunks are hashed and precached with the shell, so this costs an offline user nothing. A new overlay belongs in the same `Suspense` boundary.
- The first-run intro is **not** lazy and **is** server-rendered: `INTRO_BOOT` sets `data-intro="open"` before paint and CSS decides whether it is shown. Why: a lazy intro painted the translator first and covered it a second later — and the cover's icon became the LCP element at 2.7 s. Server-rendering it gives a first visit real content immediately, with no overlay flash for either visitor; the `noscript` rule in `__root` hides it when JavaScript cannot open the app.

- Zero-tolerance gates: `tsc`, `eslint --max-warnings 0`, `vitest` and `vite build` run in CI on every branch (`.github/workflows/ci.yml`). `react-hooks/*` findings that are deliberate carry an inline reason; never delete a disable comment without replacing the pattern.
- Typography is self-hosted (`@fontsource*` imported in `src/styles.css`). Never add a font CDN: the shell must render correctly offline and without a third-party origin in the critical path.
- The service worker precaches the app shell into `.output/public` (`outDir`) and serves `/offline.html` only when a navigation fetch fails and no document is cached (no `navigateFallback` route; `tests/e2e/pwa_navigation.py` guards two online navigations with the worker active). `scripts/check-pwa.mjs` fails the build if the precache empties — a worker that caches nothing cannot open the app offline.
- Security headers are generated after the build (`scripts/build-headers.mjs`) because the platform rewrites `_headers` last. CSP allows inline scripts only because TanStack streams per-route hydration data; every other vector is closed (no third-party script, no framing, no `<base>`, no cross-origin forms).
- Rate limits are per purpose (`takeToken` foreground full translation, `takeLiveToken` the rare salvage stream, `takeEnrichmentToken` dictionary/shadow, `takeRepairToken` silent same-model repair, `takeSpeechToken` cloud voice, `takeDictationToken` AssemblyAI sessions). The foreground bucket is sized for a continuous fast typist (180 burst / 4 per second) because every coalesced update is a full request; background work never spends it.
- Dialogs own their focus: every sheet uses `useFocusTrap` (focus in, Tab wraps, focus returns to the opener) and is `role="dialog" aria-modal`. New overlays must do the same.
- Failure surfaces are product surfaces: the 404 and error screens (`src/components/FailureScreen.tsx`) and the last-resort page (`src/lib/error-page.ts`) are translated, calm and self-contained. No status codes or stack traces are shown to a person.
- Time is an external system: read "today" through `useTodayKey()` (a `useSyncExternalStore`), never `Date.now()` during render — the statistics page must roll over at midnight without a reload.
- Verification is deterministic and quiet: `verify.ts` checks numbers in both numeral systems, names (skipping paths where transliteration is correct), question marks, Arabic punctuation and invented explanations. A repair is only shown if it clears more issues than it creates.
- The sitemap contains exactly the public pages: `/` and `/about`. `/stats` stays private (`noindex`) and out of the sitemap; the two redirected legacy paths are excluded from it on purpose.
- Quiet background work (dictionary lookup, sentence shadow, same-model deterministic repair) passes through `enqueueEnrichment` in `src/lib/translation/enrichment.ts`: a **bounded priority queue** (repair > dictionary > shadow, max 12 queued), one at a time, gap only after work that reached the network, a hang timeout that releases the door, failure isolation. Queued work whose result became irrelevant is skipped **before** any request; running work is logically aborted. Foreground translation never goes through it — why: a long session must not accumulate abandoned requests, and quiet work must never delay the sentence the person is waiting for.
- Request identity is **NFC-canonical** (`scheduler.ts normalize`): canonically equivalent input (decomposed German umlauts, Arabic hamza forms) is one request key and one translation-memory row — why: a paste and a typing of the same sentence must not be paid for twice.
- The suggestion of a different style is a pure function (`src/lib/translation/suggestion.ts`), shown once per text and style, and only when the model's reading of the situation disagrees with the chosen style.
- Top-bar controls live in `src/components/translator/AppHeader.tsx`, and the animated name in `Wordmark.tsx`; `src/routes/index.tsx` composes them instead of inlining markup, and Testing Library cleanup is registered in `src/test/setup.ts` (globals are off, so it does not happen by itself).
- The translator is a **content-led, borderless canvas**, never a viewport-filling rectangle. `ComposerField` pairs the native textarea with an `aria-hidden`, non-interactive CSS-grid mirror of the exact draft plus a zero-width trailing-line sentinel. It starts at one whole 40px line and grows only with actual wrapping/newlines: at most six lines, four at viewport heights ≤640px, three at ≤480px or while the keyboard is open; longer drafts scroll natively. An arriving/settling result must never stretch an unchanged source. The result has no artificial height floor and its actions follow the text; long answers scroll the workspace without clipping. Both scripts share the line box, language names a 32px box, and dictation shares the editor's bounds. No `ResizeObserver`, `scrollHeight` sizing writes, inline height, height transition or request-state geometry; a resize must never feed another resize (the old grow box ran ~2,300 callbacks). Depth comes from the surface tone, not borders/inset highlights or a white focus fill. Focus uses a short solid `--ring` stroke; the placeholder never fades below its token contrast. Swap is a bare icon in a transparent 44px touch target. Translation is automatic; no circular send button (Enter remains an IME-safe shortcut). `tests/e2e/field_layout.py` protects growth **and shrinkage**, whitespace, stream/settle stillness, clear-control padding, no clipping/overlap, and zero observer callbacks. This replaces the rejected fixed-three-line/screen-fill layout, not its editing/ownership safety.
- The composer (`ComposerField.tsx`) has **one input path**: React's controlled `onChange`, plus a single native `input` listener that reconciles a genuinely stale value after React's handler (Android IME/WebView). Composition candidates pause scheduling/watchdog/submission until committed; Enter/229 cannot submit a candidate. There is no polling interval and no `compositionupdate` state write — why: a timer writing the field's value into state behind an active IME fights the composition and re-renders the route for nothing.
- The composer has **one caret**, and it is the native textarea's: it is painted at the inline-start edge of the editable content box (right for RTL, left for LTR), which is exactly where the first glyph is laid out. Never draw a CSS caret, never offset one, and never "fix" alignment by moving pixels. The hidden `.composer-mirror` must repeat the field's `dir`, padding and `text-rendering` (`.composer-editor` pins `text-rendering: auto` because Chromium renders a textarea with `auto` whatever it inherits, so a document-wide optimizeLegibility made the mirror measure different lines than the field drew) — why: the mirror only exists to predict the field's wrapping, so any divergence between them moves the editor's height away from the text under the caret. `tests/e2e/composer_interactions.py` (`caret_geometry`) asserts the mirror/field agreement and the first-glyph-at-caret-edge invariant in RTL and LTR; physical IME caret behaviour remains a device checklist (TD17).
- Background analysis has **one entry**: `engine.server.ts runAnalysis(system, user, {signal, chars})`. Dictionary, sentence shadow and any future text-in/JSON-out task use it; their prompts live beside their parsers (`lexicon.ts`, `shadow.ts`), never in a provider file — why: a provider change must touch one routing function, not every feature.
- Streamed words arrive on the **whirlwind** (`stream-word-in`): a word condenses out of blur and a warm signal trail, skewed and spun, then snaps clear. It is paint-only (opacity, transform, filter, text-shadow) — never letter-spacing or width, which would reflow the paragraph on every delta. `will-change` and the layer promotion are scoped to a live stream (`.result-text[data-streaming="true"]`); a settled answer must not keep hundreds of promoted word layers. At most 28 fresh words animate per render, a word keeps its class until its own animation ends, and `prefers-reduced-motion` reduces it to a fade. The caret is decorative; the settled answer is what the live region announces. Why: the product's signature moment is the translation appearing, but it must never cost the smoothness it is meant to express.

- Provider deltas are **coalesced to one React commit per animation frame** in `useTranslator`; the settled answer is always committed from the response text, never from a scheduled paint. A full structured answer that the provider cut or that cannot be parsed is **salvaged once as plain text through the same selected model**; salvaged text is still passed through `verifyTranslation`, is never written to translation memory, and a degenerate repetition loop surfaces as an error instead of a wall of text. Why: a long paste must never end in "provider error" because a JSON envelope ran out of room, while an invented answer must never be committed.

- `max_tokens` is a **runaway ceiling, not a target**, and it is **per task class** (`providers/capabilities.ts`): full structured translation 16,384 / same-model repair ≥32,768 / analysis 65,536, all under the documented 384K provider bound and sized by `budget.ts` factors; the 8,192 live profile remains only for the salvage stream. The capability table is the single place a provider-doc change edits; thinking is explicit per class because the API defaults it **ON** with effort high, and a live probe on 2026-11-17 showed reasoning tokens are charged against `max_tokens` (a low ceiling with thinking enabled returns `length` with an empty answer). Full and repair deliberately keep thinking off for latency; analysis opts in. The provider's protocol completion is the contract for **streaming and non-streaming** replies — OpenAI `finish_reason` (`stop` ok; `length`, `content_filter`, unknown = provider error; a missing reason is not success) and Responses `response.completed` / `response.incomplete` — and `[DONE]` can never bless a truncated answer. The foreground stream route makes **one** attempt on the selected provider and never retries or waits out `Retry-After`; background work keeps its bounded retry. Why: the person explicitly asked that the chosen model answer immediately, without throttling or a silent substitute.
- Long input: the model's context is 1M tokens while the app's own schemas cap a translation at 5,000 characters, so one request always fits with large headroom and **no splitting exists**; `assertContextFits` fails a theoretically impossible input as an `input` error before a byte is sent instead of truncating or splitting — why: order, paragraph boundaries and recurring-term consistency are safer than a chunker for input that cannot occur.

- The web session record is an envelope (`Session & { at, origin }`). **A tab that has seen a newer write must not overwrite it**; an empty draft is written as an empty record, not a key deletion; legacy bare sessions still read, and `clearAll()` resets the recency epoch. Prefs/session changes from other tabs arrive through `storage` + `persist.subscribe` (a stable snapshot for `useSyncExternalStore`); no polling, no `setState` from module scope. Why: closing an old empty tab must never erase the work in another tab.
- Device archive and phrasebook are **single-key JSON arrays in the browser only**: a whole-array write (add, retag, remove, toggle, update) first compares the stored document with the cache token and re-reads when another tab wrote in between — a storage event is asynchronous and a stale snapshot used to erase newer rows. The browser document stays bounded by the storage quota; the **native Room archive is unlimited** (no `trim`, no `HISTORY_LIMIT` on that path) and `history.all()` reads it in pages so one bridge call never carries an unbounded string. Statistics derivation is memoised per archive array with a bounded key map, and the stats route builds the on-device-estimate counts in one pass. Why: statistics are derived from the archive, so trimming old rows silently rewrites a person's recorded history.

- The PWA **update pill** appears only when a controller already existed and a new worker takes over (a first install is not an update). It is dismissible and never reloads on its own — the person is usually mid-sentence. Registration stays in `src/lib/pwa.ts`; the pill lives in `src/components/UpdateNotice.tsx`.

- The practice map (`PracticeLandscape`) is a map, not a card grid: the strongest domain is the centre, the rest orbit it, every radius/ribbon comes from the archive, and the **typographic readout always states the same measures in words** so colour is never the only encoding. Nodes are real focusable buttons with `aria-pressed`, the trail ring is labelled, mount motion is reduced under `prefers-reduced-motion`, and no CSS keyframes may be added for it (transitions only, so it composes with the theme rules).


- The Capacitor shell must keep `captureInput: false` in `capacitor.config.ts`. With input capture on, Capacitor swaps the WebView's `InputConnection` for a plain `BaseInputConnection`; on the target Android 17 phone that made Arabic/German IME taps change the textarea value *without any input/composition event*, so React never saw the draft and automatic translation only started after Enter (device-verified with CDP). The stock input connection is the contract for composition, suggestions and the composer's composition guards. If a future Capacitor version makes the option safe, prove it on the phone before changing it.
- The native archive is **unlimited**: never reintroduce `historyTrim`/`HISTORY_LIMIT` on the Room path, and keep `history.all()` paged (`port.historyPage`) instead of one unbounded bridge string. The browser fallback may stay bounded by its storage quota. Why: statistics are derived from the archive, so deleting old rows silently changes a person's recorded history.
### Phase II surfaces (added 2026-11-17)

- **Hidden in this release, not deleted.** Weather and the cultural library are built, tested and
  still routed, but switched off at the one product seam (`src/lib/features.ts`:
  `SHOW_WEATHER`, `SHOW_CULTURE`). `BelowCanvas` renders nothing while both are off, so the
  translator stays one screen and neither a lazy chunk nor a weather route is reached. The modules,
  routes, corpus, stores and tests stay; re-enabling a surface is flipping its switch and updating
  its documents.
- **The translator stays first.** When switched on, weather and cultural discovery are lazy sections
  below the canvas in the same scroll container — never overlays, never part of the entry chunk,
  never a request that can delay or fail a translation. Their failures render local calm states.
- **Location is opt-in and coarse.** Never request geolocation on load; request it only from an
  explicit user gesture, with `enableHighAccuracy: false`, no watch, and round to two decimals
  *before* any request or persistence. No raw fix, no location history, no location in translation,
  voice, dictation or discovery requests. The Android manifest declares ACCESS_COARSE_LOCATION only;
  Capacitor's WebView prompt is patched coarse-only (`patches/`). Consent, revocation and removal are
  code paths with tests, not copy.
- **Weather data goes through our server.** `POST /api/weather` (and `/api/native/v1/weather`
  behind the origin gate) → provider adapter; POST-only so coordinates never enter a URL, no-store,
  bounded and validated, never logged. The normalized snapshot carries attribution + licence; the UI
  renders it from the snapshot so a provider switch changes the credit automatically. The cache is
  versioned, bounded, device-only, not in backups, and cleared by "forget everything".
- **The cultural library is written, not collected.** Every article is a three-language text about
  people, societies, language or everyday life; it carries its category, context, sources and a
  truthful machine/editorial status. No images, no media field, no museum objects, no runtime model
  calls, no external content fetch. The corpus is validated at build time (scripts/culture) and the
  content gate (npm run check:security) fails if an image, media field or museum vocabulary returns.
- **The text is the interface.** Compositions come from typography, spacing and composition variety,
  never from photos or card chrome. Browsing is cursor-paged and progressive with guards; opening an
  article restores focus and scroll; saved and seen lists stay device-only, validated, bounded and
  are cleared by "forget everything".
- **Sourcing is explicit.** Each record keeps two public references with access date and what they
  support; Reference links open only on request. Status fields must not claim human review until a
  real review happened.

- `expo/` is a separate phone app ("صدى"), not today's Android build (that stays the Capacitor shell under `android/`); its rules live in `expo/AGENTS.md` — why: two products must not share UI, storage or prompts.

### Android shell (added 2026-11-16)

- The Capacitor plugin proxy is **not a thenable**. Never return it from an async function or resolve a promise with it: its fallback getter builds `then()` and the bridge rejects. Use `asNonThenable()` from `src/lib/native/plugin.ts` for every plugin, including `LinguaTts` — this defect shipped in 1.0.2 and silently disabled all persistence.
- The native build defines `VITE_NATIVE_SHELL`; the prerendered HTML must be the boot cover, never the translator. The client cannot know the restored draft before the bridge answers, so prerendering the translator reintroduces React hydration error #418.
- Native reads/writes stay **closed until a complete snapshot is applied** (`setNativeSettingsReady(true)` after `nativePort.hydrate()`). A timed-out boot is "storage unavailable", never "empty archive": whole-table writes must never run from an unhydrated cache.
- `applyStoredAppearance()` runs on the **success** boot path too (theme, locale, intro gate live in DataStore, not localStorage). A cold start that ignores the saved theme or replays the intro is a regression.
- Android back is one cancelable `lingua:back` event owned by `dispatchBack()`: overlays call `useAndroidBack`/`preventDefault`, the route handler only claims its own sheets/keyboard, non-root routes go back, and only the translator root exits. Do not add a second back listener that exits directly.
- The system-bar strip is native window background. `LinguaChrome.setBackground` paints it from the active canvas colour; it is re-applied after the splash theme and after theme changes. Do not hard-code the launch colour for a light/vivid user.
- Release signing is fail-closed: no upload key means no release artefact. `-PallowDebugSigning=true` is a clearly-warned, non-publishable review build only. Never restore the silent debug-key fallback.
- `android/gradle.properties` pins the Gradle and Kotlin-daemon locale to English. Room's KSP generator formats schema integers through the JVM locale, so an Arabic-locale host otherwise writes Arabic-Indic digits and the build stops compiling.
- `BackupReader` decodes a picked backup as one bounded UTF-8 document. Never decode per buffer: a multi-byte character split at a boundary makes a valid backup fail its digest.
- Native request bodies are bounded before schema validation and admission (`parseAdmittedJson`/`boundedJson`), and the origin gate has tests in `src/lib/native/gate.server.test.ts`. The browser-only `http://localhost` origin is enabled only when `NODE_ENV` is explicitly `development` or `test`.
- The packaged shell gets its CSP from `scripts/prepare-native-web.mjs`; do not remove that injection or weaken the policy without a device smoke test.
- Android device claims follow the same rule as everything else: emulator-5554 is API 35 / WebView 124; API 24–29, OEM keyboards, foldables and physical hardware are NOT_VERIFIED until run.

# Repository Guidelines

## Project Structure & Module Organization
- `src/` contains the plugin source (TypeScript). Core entry points live in `src/core/`, with feature pipelines in `src/live-preview/` and `src/reading-mode/`, and shared utilities in `src/shared/`.
- `views/` and `editor-extensions/` (inside `src/`) hold UI panels and editor behaviors.
- `src/pandoc/` is the optional export with Pandoc. See `docs/pandoc-architecture.md` for its folders, its stored settings, and where to add things.
- `tests/` is split into `unit/`, `integration/`, and `e2e/` suites (see `tests/README.md`); shared Jest mocks live in `__mocks__/`.
- `lua_filter/` contains the Pandoc Lua filters for custom label lists, fenced divs, citations, and slides.
- `csl/` and `reveal/` hold works of others which the build puts into `main.js` as text: citation styles, and reveal.js. See the README in each, and do not edit their files.
- `build/` has the code which the build takes out of works of others (`patches.mjs`), what `esbuild.config.mjs` checks after a build, the review of the bundle, and the licenses for `THIRD-PARTY-NOTICES.md`.
- Root assets/config include `styles.css`, `manifest.json`, `esbuild.config.mjs`, and `tsconfig.json`.

## Build, Test, and Development Commands
- `npm install` installs dependencies.
- `npm run dev` runs the esbuild dev workflow for local development.
- `npm run build` produces the production build. It fails if a package is in the bundle twice, or if `THIRD-PARTY-NOTICES.md` does not name what the bundle has.
- `npm run notices` builds, and writes `THIRD-PARTY-NOTICES.md` anew. Run it after a change of the dependencies, of `csl/`, or of `reveal/`, and read what has changed.
- `npm run review:bundle` searches the built `main.js` for what the review of the Obsidian community directory forbids. Run it after `npm run build`.
- `npm run lint` runs ESLint across the configured repository lint target.
- `npm run lint:obsidian` runs the checks of the Obsidian community directory, which delists the plugin if they fail.
- `npm run typecheck` checks the types of `src/`, which neither the build nor Jest does.
- `npm run typecheck:tests` checks the types of the specs and fixtures in `tests/unit/` and `tests/integration/`. `tests/tsconfig.json` leaves out `unit/reading-mode` and `unit/editor-extensions`, which still have errors, and `tests/e2e/`.
- `npm test` runs Jest unit/integration tests.
- `npm run test:e2e` runs WebdriverIO E2E tests; `npm run test:e2e:dev` increases WDIO logging, and `npm run test:e2e:hidden` runs them in an invisible desktop.
- `npm run test:all` runs unit/integration + E2E.

## Coding Style & Naming Conventions
- TypeScript-first; follow ESLint rules in `eslint.config.mjs`.
- Use 4-space indentation, single quotes, and semicolons as seen in `src/`.
- Import order follows the architecture guide: External → Types → Constants → Patterns → Utils → Internal.
- Try to keep typescript files in src ≤500 lines and functions ≤50 lines (this is not a hard constraint. This is for maintainability. Don't shorten the code to make it ugly just because of this constraint)
- Naming: `PascalCase` for classes/types, `camelCase` for functions/vars, `UPPER_SNAKE_CASE` for constants.
- File names: `camelCase` for new files, also for those with a class. Older files in `PascalCase` keep their name until they are changed anyway.
- Constants and regular expressions go next to the code which uses them, and to `src/shared/` or `src/core/constants/` if several modules do. The CSS classes of the views are in `src/core/constants/cssConstants.ts`. Those of the export are written where they are used, and start with `pem-export-`, `pem-preset-`, or `pem-pandoc-`.

## Testing Guidelines
- Jest covers unit/integration tests; WDIO + Mocha covers E2E.
- Place tests under `tests/unit/`, `tests/integration/`, and `tests/e2e/specs/`.
- Naming: unit and integration tests end with `.spec.ts`, and E2E tests with `.e2e.ts`.
- Reuse mocks in `__mocks__/` where possible.
- By default, run E2E tests with `npm run test:e2e:hidden`, which takes the same arguments as `test:e2e` (`-- --spec <file>`). It needs KWin and Bubblewrap, and runs them in an invisible desktop with its own D-Bus and configuration folder, so that their windows neither take the focus nor receive keys. It renders on the NVIDIA card if that is idle, else on the Intel card if that is idle, and else on the CPU; `E2E_GPU=nvidia|intel|cpu` overrides this. Run `npm run build` first, as the tests load `main.js`.

## Fenced Div Cross-Reference Notes
- Pandoc fenced divs render ids/classes on the div but do not render class names as titles by default.
- Live Preview and Reading mode resolve known fenced-div citations such as `@id` and `[see @a; @b, p. 3]` into generated reference text; citations with any unknown key remain raw/preserved for other citation processors.
- Fenced-div block titles render when a `title` attribute is present or when at least one class other than `unnumbered` (also written `{-}`) and `no-num` is present. Otherwise the block has no visible title, though an id-only reference still uses `Div` as its reference type.
- `lua_filter/FencedDivExtendedSyntax.lua` normalizes readable fenced-div shorthand for Pandoc export, and wires fenced-div titles and cross-references in exported output.
- Fenced-div titles and numbers come from `DocumentDivs` for all views. Keep what shows references to them aligned: `live-preview/decorations/inline/fencedDivReferences.ts`, `reading-mode/features/fenced-divs/divReferences.ts`, `shared/rendering/references.ts` (panels, hover previews, and table cells), and `FencedDivReferenceSuggest`.
- What a citation is comes from `src/shared/inline/citationReader.ts` for all views, through `citations.ts`. The Lua filter has its own copy of the rules for openings, titles, numbers, and citations, so change both. [Fenced divs](docs/fenced-divs.md#development) lists the files.

## Optional Pandoc Integration Notes
- Pandoc export/rendering support belongs in an isolated optional module under `src/pandoc/`.
- Keep Pandoc as an optional desktop-only dependency. Do not require Pandoc, Node process APIs, or Electron APIs during normal plugin startup or existing Live Preview/Reading mode rendering.
- The core rendering features must continue to work when Pandoc is missing, disabled, or unavailable on mobile.
- Develop the Pandoc module in three layers: keep pure export/profile/preview logic in `src/pandoc/core/`, Obsidian UI/workspace/rendering code in `src/pandoc/gui/obsidian/`, and process/filesystem/Electron/platform behavior in `src/pandoc/os/common/`.
- Add new host capabilities through core ports instead of importing Obsidian, DOM, Node, or Electron APIs into core; keep preview support registration-based with core format modules and GUI renderer modules.
- Prefer service boundaries that accept argument arrays and injectable process runners; avoid shell-string command construction except for explicit custom shell profiles with `type: "custom"` and `shell: true`, and for the fixed command which reads the man page of Pandoc (`src/pandoc/core/catalog/loadCatalog.ts`).
- UI should be task-oriented around export profiles, output paths, bundled Lua filters, extra args, and output preview rather than exposing raw command templates as the primary workflow.

## Bug Fixing Guidelines
- read `docs/architecture.md` before fixing the bug ("Find a bug" tells where to look), and keep this doc up to date
- for a bug of the export, read `docs/pandoc-architecture.md` instead ("Finding A Bug"), and keep it up to date. `tests/unit/docs/codeReferences.spec.ts` fails if it names a file or an identifier which the code does not have
- Reproduce the bug in failing test first, and then fix the bug, and then refactor the fix to make the code look more organized if needed

## Staying In The Obsidian Community Directory
- Obsidian reviews each release automatically, and delists the plugin if there are errors. Version 1.8.9 was delisted on 2026-11-30, most likely for its `eslint-disable` comments. Version 1.8.10 was rejected for `createElement('script')` in `main.js`, in code of JSZip and reveal.js which never ran. Warnings do not delist a plugin.
- `npm run lint:obsidian` must have no errors. Fix the code instead of relaxing `eslint.obsidian.config.mjs` or `stylelint.config.mjs`, which only follow what Obsidian publishes.
- Do not add `eslint-disable` comments to `src/`. The review rejects them without a description, and for many rules even with one.
- Do not use lookbehinds (`(?<!a)`, `(?<=a)`) in regular expressions, as iOS before 16.4 does not support them. The linter does not see those in template strings.
- Do not use `window.alert`, `window.confirm`, or `window.prompt`. `askToConfirm` in `src/pandoc/gui/obsidian/modals/confirmModal.ts` asks in a dialog.
- In `styles.css`, a more specific selector comes after the less specific ones which end in the same element or class, also across sections. [The stylesheet](docs/development.md#the-stylesheet) tells where a rule goes, and what else Stylelint wants.
- Do not use `eval` or `new Function`, assign to `innerHTML` anything but an empty string, or create `script` or `style` elements. CSS belongs in `styles.css`.
- The review also reads the built `main.js`, so a new runtime dependency can fail it. Check what the dependency does with scripts, `eval`, WebAssembly, and the network before adding it. `npm run review:bundle` finds such code. A place which is there on purpose is in `ALLOWED` in `build/reviewBundle.mjs`, with the reason. Do not allow `script` elements, `eval`, or `new Function` there: take them out in `build/patches.mjs`, as the review rejects or reports them even if they never run.
- Follow the [developer policies](https://docs.obsidian.md/Developer+policies): no telemetry, and nothing which updates the plugin or installs its dependencies. The README must disclose network use and access to files outside of the vault, and say why they are needed.
- Before a release, ask the user to run **Review branch** in the dashboard of [community.obsidian.md](https://community.obsidian.md), which is the real review. After it, check that **Add to Obsidian** on the [page of the plugin](https://community.obsidian.md/plugins/pandoc-extended-markdown) is not greyed out.

## Commit & Pull Request Guidelines
- Recent commits are short, imperative, one-line summaries (e.g., “Fix…”, “Add…”, “Address…”); follow that style and avoid scopes unless needed.
- Before every commit, run `npm run lint`, `npm run lint:obsidian`, `npm run typecheck`, and `npm run typecheck:tests`, and resolve all reported errors. GitHub also runs `npm test`, `npm run build`, and `npm run review:bundle` for each push.
- PRs should include: a concise summary, testing notes (commands + results), linked issues when applicable, and screenshots/GIFs for UI or CSS changes.
- Update `README.md` and docs in `docs/` when behavior or structure changes.

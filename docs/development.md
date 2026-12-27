# Development

[Architecture](architecture.md) explains how the code is organized, and
[tests/README.md](../tests/README.md) how it is tested.

```bash
npm install
npm run dev               # Build main.js, and again after each change
npm run build             # Build main.js for a release
npm run notices           # The same, and write THIRD-PARTY-NOTICES.md anew
npm run review:bundle     # Search the built main.js for what the review of Obsidian forbids
npm run lint
npm run lint:obsidian     # What the review of the Obsidian community directory rejects
npm run typecheck         # Check the types of src/, which neither the build nor Jest does
npm run typecheck:tests   # Check the types of the specs and fixtures in tests/unit/ and tests/integration/
npm test                  # Unit and integration tests
npm run test:e2e          # Tests in a real Obsidian. They load main.js, so build it first
npm run test:e2e:hidden   # The same without visible windows. Needs KWin and Bubblewrap
```

To try a build, link the repository into the plugin folder of a vault, and reload the plugin after each change:

```bash
ln -s "$PWD" /path/to/vault/.obsidian/plugins/pandoc-extended-markdown
```

## What The Plugin Follows

1. **Pandoc 3.14.** What it reads in a note is what the views show. Try an example before changing a rule:

   ```bash
   printf 'text\n: x\n' | pandoc -f markdown+lists_without_preceding_blankline -t native
   ```

2. **The documents in this folder.** They say where the plugin differs from Pandoc on purpose, such as in
   custom labels and the shorthand of fenced divs. [Syntax reference](syntax-reference.md) has all of the syntax.
3. **The code.** If it differs from both, it is a bug.

## Changes

- Write a failing test before fixing a bug.
- Run `npm run lint`, `npm run lint:obsidian`, `npm run typecheck`, `npm run typecheck:tests`, and `npm test` before
  a commit. GitHub runs them for each push, and then `npm run build` and `npm run review:bundle` (`check.yml`). It has Node 22 and
  Pandoc 3.14, and no LaTeX, so the tests which need LaTeX only run on your computer
  ([tests/README.md](../tests/README.md#what-the-pandoc-specs-need)).
- A tag makes a release (`release.yml`). It runs the same commands first, so a release is built from
  `package-lock.json` and has passed the checks. It makes a draft with `main.js`, `manifest.json`, and `styles.css`,
  and attests that GitHub has built them from this repository.
- Update the documents if they say something else than the code. Tests run the examples in
  [List editing](list-editing.md) and the tables in [Fenced divs](fenced-divs.md).
- Commit messages have one short line which starts with a verb, like `Fix fenced div reference rendering`.

## The Build

`esbuild.config.mjs` makes `main.js` from `src/core/main.ts`. The Lua filters, the citation styles, reveal.js, and
the text of the manual of Pandoc are in it as text. `npm run build` minifies it, and `npm run dev` does not.

- The bundle has `build/chartStub.js` in the place of chart.js. pptxviewjs draws the charts of a PowerPoint file with
  chart.js, and Pandoc writes none.
- The build removes code of pptxviewjs which could load JSZip from a server.
- The build takes out code which the plugin never runs, and which the review of Obsidian rejects (`build/patches.mjs`):
  the script elements in JSZip and in reveal.js, and a `new Function` in JSZip. So web slides ignore the old option
  `dependencies` of reveal.js, which the templates of Pandoc do not use.
- `npm run build` fails in these cases. The message says what to do:
    - A package is in the bundle twice, in two versions or two builds.
    - `THIRD-PARTY-NOTICES.md` does not name what the bundle has. `npm run notices` writes it anew from the list of
      the bundled files and the licenses in `node_modules/` and `build/licenses/`. Read what has changed, as it is
      what the plugin tells its users about the works of others.
    - pptxviewjs has changed the code for JSZip or for chart.js. Update the pattern in `esbuild.config.mjs`.
    - JSZip or reveal.js has changed the code which the build takes out. Update `build/patches.mjs`.
- After the build, `main.js` only has characters of Latin-1. Others are written as escapes.
- `npm run review:bundle` reads `main.js` after a build (`build/reviewBundle.mjs`). It searches for what the review
  of Obsidian forbids, and which a library can bring without the lint seeing it: `eval`, `new Function`,
  lookbehinds, `script` and `style` elements, HTML from text, network calls, WebAssembly, workers, and the dialogs of
  the browser. It searches the files which are in the bundle as text only for `eval`, `new Function`, and `script`
  elements. A place which is there on purpose is in the list `ALLOWED` of this file, with the reason. Add a
  place only after you have read the code around it.

## The Review Of Obsidian

The [community directory](https://community.obsidian.md/plugins/pandoc-extended-markdown) reviews each release, and
delists the plugin if there are errors. `npm run lint:obsidian` finds most of them, with the configuration which
Obsidian publishes for this. `npm run lint:obsidian:all` also shows the warnings, which do not delist a plugin.

- Fix what it reports instead of disabling the rule. The review rejects most `eslint-disable` comments, and all
  of them without a description.
- Regular expressions cannot have lookbehinds, such as `(?<!a)`, as iOS before 16.4 does not support them. The rule
  does not see those in template strings.
- GitHub checks each week with the latest rules (`obsidian-review.yml`), as they can change between releases.
- The review also reads the built `main.js`, and searches for malware. It does not know what is a text or never runs:
  it rejected 1.8.10 for `createElement('script')`, which only JSZip and reveal.js had. `npm run review:bundle` looks for the same
  things ([above](#the-build)), but it is not the review. Before a release, run the review on the branch with
  **Review branch** on the page of the plugin in the dashboard of the directory.
- Before a new dependency, check what it does with scripts, `eval`, WebAssembly, and the network.

### The Stylesheet

`npm run lint:obsidian` also checks `styles.css` with Stylelint (`stylelint.config.mjs`). It has the rules of
Obsidian and the generic rules of `stylelint-config-standard`, which the configuration of Obsidian extends.

- **A more specific selector comes later** (`no-descending-specificity`). Stylelint compares all selectors which end
  in the same element or class, such as `.a button` and `.b button:hover`, also if they belong to different
  sections. A rule which a later section would have to precede is in the last section, **Rules Which Follow The
  Others**, under the name of the section which it comes from. Write a new rule into the section of its part, and
  move it there only if Stylelint asks for it.
- Moving a rule changes what an element looks like if another rule has the same specificity, sets the same
  property, and matches the same element. The order in the stylesheet decides many such cases, for example between
  a control and the place which it is in. So check this before you move a rule, and keep the order which the rules
  of the last section have.
- A class of Obsidian or CodeMirror with a capital letter is written as an attribute:
  `[class~="HyperMD-list-line"]`. It matches the same elements with the same specificity, and
  `selector-class-pattern` only allows names in kebab-case.
- Properties with a prefix are not allowed (`property-no-vendor-prefix`). So the fade at the end of a preview in
  the panels uses `mask-image`. An Obsidian whose installer has an Electron before 28 does not know it, and cuts
  the text off without a fade.
- Stylelint writes a media query for a width as `(width <= 720px)`. iOS before 16.4 does not understand this form,
  so only the export has such queries, as it is for desktop only.

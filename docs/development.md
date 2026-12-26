# Development

[Architecture](architecture.md) explains how the code is organized, and
[tests/README.md](../tests/README.md) how it is tested.

```bash
npm install
npm run dev               # Build main.js, and again after each change
npm run build             # Build main.js for a release
npm run lint
npm run lint:obsidian     # What the review of the Obsidian community directory rejects
npm run typecheck         # Check the types of src/, which neither the build nor Jest does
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
- Run `npm run lint`, `npm run lint:obsidian`, `npm run typecheck`, and `npm test` before a commit. GitHub runs
  them for each push.
- Update the documents if they say something else than the code. Tests run the examples in
  [List editing](list-editing.md) and the tables in [Fenced divs](fenced-divs.md).
- Commit messages have one short line which starts with a verb, like `Fix fenced div reference rendering`.

## The Review Of Obsidian

The [community directory](https://community.obsidian.md/plugins/pandoc-extended-markdown) reviews each release, and
delists the plugin if there are errors. `npm run lint:obsidian` finds most of them, with the configuration which
Obsidian publishes for this. `npm run lint:obsidian:all` also shows the warnings, which do not delist a plugin.

- Fix what it reports instead of disabling the rule. The review rejects most `eslint-disable` comments, and all
  of them without a description.
- Regular expressions cannot have lookbehinds, such as `(?<!a)`, as iOS before 16.4 does not support them. The rule
  does not see those in template strings.
- GitHub checks each week with the latest rules (`obsidian-review.yml`), as they can change between releases.
- `esbuild.config.mjs` removes code of pptxviewjs which could load JSZip from a server. If an update changes this
  code, the build fails until the pattern there is updated.
- The review also reads the built `main.js`, and searches for malware. Before a release, run it on the branch with
  **Review branch** on the page of the plugin in the dashboard of the directory.

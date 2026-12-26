# Citation Styles

The `.csl` files in this folder are works of the [Citation Style Language project](https://citationstyles.org/) and its
contributors. They come unchanged from the branch `master` of
[github.com/citation-style-language/styles](https://github.com/citation-style-language/styles), as it was on 2026-12-25.
Each file names its authors, contributors, and rights itself.

They are licensed under the
[Creative Commons Attribution-ShareAlike 3.0 Unported license](https://creativecommons.org/licenses/by-sa/3.0/), and not
under the MIT license of the plugin. The build puts their text into `main.js`, and the plugin writes them as files into
the folder `csl` in its own folder.

Do not edit them. To update one, replace it with the file of the project. Then run `node csl/makeSamples.mjs`, which
makes `src/pandoc/metadata/style-samples.json` with the installed Pandoc. To add one, also add it to `BUNDLED_STYLES` in
`src/pandoc/core/citations/styles.ts` and to `STYLE_RESOURCES` in `src/pandoc/gui/obsidian/workspace/resources.ts`.

Chicago with author and date has no file here, as Pandoc has it itself.

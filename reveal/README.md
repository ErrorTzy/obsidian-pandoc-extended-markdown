# reveal.js

This folder has [reveal.js](https://revealjs.com) 6.0.2 from the npm package `reveal.js`. Web slides need it. The build
puts its text into `main.js`, and the plugin writes it as files into the folder `web/reveal.js` in its own folder once
somebody makes web slides in one file. Otherwise, Pandoc would download it from unpkg.com for each export and each preview.

reveal.js is a work of Hakim El Hattab and its contributors, under the MIT license in [LICENSE](LICENSE). The fonts
Source Sans Pro and League Gothic, which some themes use, are under the SIL Open Font License. Each has
its own license file: [fonts/source-sans-pro-LICENSE](fonts/source-sans-pro-LICENSE) and
[fonts/league-gothic-LICENSE](fonts/league-gothic-LICENSE). [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) has
the notices of all works in `main.js`, also of the libraries fitty and marked, which are inside of the scripts here.

These things differ from the package:

- Only what the template of Pandoc loads is here: the script, its styles, the themes, and the plugins `notes`, `search`, and `zoom`.
- The scripts end with `.txt`, so that the build reads them as text.
- The themes have no fonts inside. Those with a font of the package get it from `fonts/`, where each font is only once.
  Imports of fonts from Google are removed, so that these themes use the fonts of the system.

The build also takes the function out of the script which loads other scripts (`build/patches.mjs`), as the review of
Obsidian rejects it in `main.js`. Only the old option `dependencies` of reveal.js needs it.

Do not edit the files for other reasons. To update them, replace them with those of a new package, make the same
changes, and run `npx jest tests/integration/pandoc/fileTypes.spec.ts`, which exports without the internet. The paths
which the templates of Pandoc use are in `src/pandoc/gui/obsidian/workspace/revealFiles.ts`.

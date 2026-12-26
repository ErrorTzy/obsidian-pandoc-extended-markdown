import leagueGothic from '../../../../../reveal/fonts/league-gothic.css';
import sourceSansPro from '../../../../../reveal/fonts/source-sans-pro.css';
import notes from '../../../../../reveal/notes.js.txt';
import resetStyles from '../../../../../reveal/reset.css';
import revealStyles from '../../../../../reveal/reveal.css';
import reveal from '../../../../../reveal/reveal.js.txt';
import search from '../../../../../reveal/search.js.txt';
import beige from '../../../../../reveal/theme/beige.css';
import blackContrast from '../../../../../reveal/theme/black-contrast.css';
import black from '../../../../../reveal/theme/black.css';
import blood from '../../../../../reveal/theme/blood.css';
import dracula from '../../../../../reveal/theme/dracula.css';
import league from '../../../../../reveal/theme/league.css';
import moon from '../../../../../reveal/theme/moon.css';
import night from '../../../../../reveal/theme/night.css';
import serif from '../../../../../reveal/theme/serif.css';
import simple from '../../../../../reveal/theme/simple.css';
import sky from '../../../../../reveal/theme/sky.css';
import solarized from '../../../../../reveal/theme/solarized.css';
import whiteContrast from '../../../../../reveal/theme/white-contrast.css';
import white from '../../../../../reveal/theme/white.css';
import zoom from '../../../../../reveal/zoom.js.txt';

/** The files of reveal.js where the templates of Pandoc look for them. See reveal/README.md. */
export const REVEAL_FILES: Array<[path: string, content: string]> = [
    ['dist/reset.css', resetStyles],
    ['dist/reveal.css', revealStyles],
    ['dist/reveal.js', reveal],
    ...Object.entries({ notes, search, zoom }).flatMap(([name, script]): Array<[string, string]> => [
        [`dist/plugin/${name}.js`, script],
        // Until Pandoc 3.13, the templates were for reveal.js 5.
        [`plugin/${name}/${name}.js`, script]
    ]),
    ...withFont(sourceSansPro, { black, 'black-contrast': blackContrast, white, 'white-contrast': whiteContrast }),
    ...withFont(leagueGothic, { beige, league, moon, solarized }),
    ...withFont('', { blood, dracula, night, serif, simple, sky })
];

function withFont(font: string, themes: Record<string, string>): Array<[string, string]> {
    return Object.entries(themes).map(([name, theme]) => [`dist/theme/${name}.css`, font + theme]);
}

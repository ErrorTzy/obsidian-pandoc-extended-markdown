import bundledSamples from '../../metadata/style-samples.json';
import type { StyleSample } from './styleSample';

/** A language for which there is a sample of each style. */
export type SampleLanguage = 'en' | 'zh';

export interface BundledStyle {
    /** The name of its file without `.csl`. */
    id: string;
    name: string;
    /** Who uses it. */
    use: string;
    /** For styles which are made for texts in one language. */
    language?: SampleLanguage;
}

/** The style which Pandoc uses without a file. In settings it stands where others have the path of a file. */
export const PANDOC_STYLE = 'chicago-author-date';
/** The standard for texts in Chinese. */
export const CHINESE_STYLE_ID = 'china-national-standard-gb-t-7714-2025-numeric';
/** The folder with the files of the bundled styles, as a template. */
export const STYLE_DIR = '${pluginDir}/csl';

const CHINESE_STANDARD = 'National standard of China';
const OLD_CHINESE_STANDARD = `${CHINESE_STANDARD}, earlier edition`;

/** The styles which the plugin has, the most common ones first. All but the first have a file in `csl/`. */
export const BUNDLED_STYLES: BundledStyle[] = [
    { id: PANDOC_STYLE, name: 'Chicago, author and date', use: 'Many fields' },
    { id: 'chicago-notes-bibliography', name: 'Chicago, notes', use: 'Footnotes, for history and the arts' },
    { id: 'apa', name: 'APA', use: 'Psychology and social sciences' },
    { id: 'modern-language-association', name: 'MLA', use: 'Languages and literature' },
    { id: 'ieee', name: 'IEEE', use: 'Engineering and computer science' },
    { id: 'nlm-citation-sequence', name: 'Vancouver', use: 'Medicine' },
    { id: 'harvard-cite-them-right', name: 'Harvard', use: 'Cite Them Right, for many British universities' },
    { id: 'nature', name: 'Nature', use: 'Natural sciences' },
    { id: 'american-medical-association', name: 'AMA', use: 'American Medical Association' },
    { id: 'american-chemical-society', name: 'ACS', use: 'American Chemical Society' },
    { id: 'american-mathematical-society-numeric', name: 'AMS', use: 'American Mathematical Society, numbers' },
    { id: CHINESE_STYLE_ID, name: 'GB/T 7714—2025, numbers', use: CHINESE_STANDARD, language: 'zh' },
    {
        id: 'china-national-standard-gb-t-7714-2025-author-date',
        name: 'GB/T 7714—2025, author and date',
        use: CHINESE_STANDARD,
        language: 'zh'
    },
    {
        id: 'china-national-standard-gb-t-7714-2015-numeric',
        name: 'GB/T 7714—2015, numbers',
        use: OLD_CHINESE_STANDARD,
        language: 'zh'
    },
    {
        id: 'china-national-standard-gb-t-7714-2015-author-date',
        name: 'GB/T 7714—2015, author and date',
        use: OLD_CHINESE_STANDARD,
        language: 'zh'
    }
];

/** What settings and presets have for a bundled style: the path of its file as a template. */
export function bundledStyleValue(id: string): string {
    return id === PANDOC_STYLE ? PANDOC_STYLE : `${STYLE_DIR}/${id}.csl`;
}

export function findBundledStyle(value: string): BundledStyle | undefined {
    return BUNDLED_STYLES.find(({ id }) => bundledStyleValue(id) === value);
}

/** Was made with Pandoc by `csl/makeSamples.mjs`. */
export function bundledSample(id: string, language: SampleLanguage): StyleSample {
    return (bundledSamples as Record<string, Record<SampleLanguage, StyleSample>>)[id][language];
}

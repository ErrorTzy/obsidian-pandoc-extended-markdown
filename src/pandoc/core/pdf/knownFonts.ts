import { normalizeRanges, parseCharacterRanges } from './characterRanges';
import { scriptInfo } from './scripts';
import type { PandocPlatformInfo } from '../ports';
import type { FontFace } from './fontFaces';
import type { FontScript } from './scripts';

export interface FreeFont {
    name: string;
    url: string;
}

/** The first of these which is installed and fits is preselected. Those with serifs match LaTeX best. */
const PREFERRED_FONTS: Partial<Record<FontScript, string[]>> = {
    'zh-Hans': [
        'Noto Serif CJK SC', 'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'SimSun', 'Noto Sans CJK SC',
        'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', 'LXGW WenKai',
        'WenQuanYi Zen Hei', 'WenQuanYi Micro Hei'
    ],
    'zh-Hant': [
        'Noto Serif CJK TC', 'Noto Serif TC', 'Source Han Serif TC', 'Noto Serif CJK HK', 'Songti TC', 'PMingLiU',
        'Noto Sans CJK TC', 'Noto Sans TC', 'Source Han Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'LXGW WenKai TC'
    ],
    ja: [
        'Noto Serif CJK JP', 'Noto Serif JP', 'Source Han Serif', 'Hiragino Mincho ProN', 'Yu Mincho', 'MS Mincho',
        'IPAexMincho', 'IPAMincho', 'Noto Sans CJK JP', 'Noto Sans JP', 'Source Han Sans', 'Yu Gothic', 'MS Gothic'
    ],
    ko: [
        'Noto Serif CJK KR', 'Noto Serif KR', 'Source Han Serif K', 'AppleMyungjo', 'Batang', 'Noto Sans CJK KR',
        'Noto Sans KR', 'Source Han Sans K', 'Apple SD Gothic Neo', 'Malgun Gothic'
    ],
    code: [
        'DejaVu Sans Mono', 'Noto Sans Mono', 'Liberation Mono', 'Menlo', 'Consolas', 'Courier New', 'FreeMono'
    ],
    emoji: ['Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Emoji']
};
const PREFERRED_TEXT_FONTS = [
    'CMU Serif', 'Libertinus Serif', 'Noto Serif', 'DejaVu Serif', 'Liberation Serif', 'Times New Roman', 'Cambria',
    'DejaVu Sans', 'Noto Sans', 'Arial', 'Segoe UI', 'Segoe UI Symbol', 'Arial Unicode MS', 'Noto Sans Symbols2',
    'FreeSerif', 'FreeSans'
];

const NOTO_CJK_FILES = 'https://github.com/notofonts/noto-cjk/releases/download';
const WENKAI_FILES = 'https://github.com/lxgw';
/** The files themselves, as newcomers cannot know which one of a project they need. */
const FREE_CJK_FONTS: Partial<Record<FontScript, FreeFont[]>> = {
    'zh-Hans': [
        notoSerif('SC', 69, 'Serif2.003/14_NotoSerifSC.zip'),
        notoSans('SC', 50, 'Sans2.004/18_NotoSansSC.zip'),
        {
            name: 'LXGW WenKai, like handwriting (26 MB)',
            url: `${WENKAI_FILES}/LxgwWenKai/releases/latest/download/LXGWWenKai-Regular.ttf`
        }
    ],
    'zh-Hant': [
        notoSerif('TC', 47, 'Serif2.003/15_NotoSerifTC.zip'),
        notoSans('TC', 34, 'Sans2.004/19_NotoSansTC.zip'),
        {
            name: 'LXGW WenKai TC, like handwriting (15 MB)',
            url: `${WENKAI_FILES}/LxgwWenkaiTC/releases/latest/download/LXGWWenKaiTC-Regular.ttf`
        }
    ],
    ja: [notoSerif('JP', 37, 'Serif2.003/12_NotoSerifJP.zip'), notoSans('JP', 28, 'Sans2.004/16_NotoSansJP.zip')],
    ko: [notoSerif('KR', 40, 'Serif2.003/13_NotoSerifKR.zip'), notoSans('KR', 27, 'Sans2.004/17_NotoSansKR.zip')]
};
const NOTO: FreeFont = { name: 'Noto fonts', url: 'https://fonts.google.com/noto/fonts' };
const NOTO_EMOJI: FreeFont = {
    name: 'Noto Color Emoji',
    url: 'https://fonts.google.com/noto/specimen/Noto+Color+Emoji'
};

const HAN = '3000-303f 4e00-9fa5 ff01-ff5e';
const LATIN = '20-7e a0-ff';
const EUROPEAN = `${LATIN} 100-17f 384-3ce 400-45f 490-491 2010-2026 2030-203a 20ac 2116 2122 2190-2195 2260-2265`;
/** Fonts which every computer with this system has, and what they surely have. */
const SYSTEM_FONTS: Partial<Record<PandocPlatformInfo['os'], Array<[family: string, characters: string]>>> = {
    windows: [
        ['Microsoft YaHei', `${LATIN} ${HAN}`], ['Microsoft JhengHei', `${LATIN} ${HAN}`],
        ['MS Gothic', `${LATIN} 3040-30ff ${HAN}`], ['Malgun Gothic', `${LATIN} 3131-318e ac00-d7a3 ${HAN}`],
        ['Times New Roman', EUROPEAN], ['Courier New', `${EUROPEAN} 2500-256c`], ['Segoe UI Emoji', '1f300-1f64f']
    ],
    mac: [
        ['Songti SC', `${LATIN} ${HAN}`], ['Songti TC', `${LATIN} ${HAN}`],
        ['Hiragino Mincho ProN', `${LATIN} 3040-30ff ${HAN}`],
        ['Apple SD Gothic Neo', `${LATIN} 3131-318e ac00-d7a3 ${HAN}`],
        ['Times New Roman', EUROPEAN], ['Menlo', `${EUROPEAN} 2500-256c`], ['Apple Color Emoji', '1f300-1f64f']
    ]
};

export function preferredFonts(script: FontScript): string[] {
    const { name, tag, unicode } = scriptInfo(script);
    // The Noto fonts have the name of the script in Unicode: Myanmar, and not Burmese.
    const notoName = (unicode ?? name).replace(/_/g, ' ');
    const notoFonts = tag ? [`Noto Serif ${notoName}`, `Noto Sans ${notoName}`, `Noto Naskh ${notoName}`] : [];

    return PREFERRED_FONTS[script] ?? [...notoFonts, ...PREFERRED_TEXT_FONTS];
}

export function freeFonts(script: FontScript): FreeFont[] {
    return FREE_CJK_FONTS[script] ?? [script === 'emoji' ? NOTO_EMOJI : NOTO];
}

function notoSerif(region: string, megabytes: number, file: string): FreeFont {
    return { name: `Noto Serif ${region}, for long texts (${megabytes} MB)`, url: `${NOTO_CJK_FILES}/${file}` };
}

function notoSans(region: string, megabytes: number, file: string): FreeFont {
    return { name: `Noto Sans ${region}, clear and modern (${megabytes} MB)`, url: `${NOTO_CJK_FILES}/${file}` };
}

export function assumedSystemFonts(os: PandocPlatformInfo['os']): FontFace[] {
    return (SYSTEM_FONTS[os] ?? []).map(([family, characters]) => ({
        family,
        readInfo: async () => ({ characters: normalizeRanges(parseCharacterRanges(characters)), isMonospaced: false })
    }));
}

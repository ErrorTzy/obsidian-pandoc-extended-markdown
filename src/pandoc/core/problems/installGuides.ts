import { freeFonts } from '../pdf/knownFonts';
import { scriptInfo } from '../pdf/scripts';
import type { PandocPlatformInfo, PandocSystemPort } from '../ports';
import type { PdfFontChoice } from '../pdf/pdfFonts';
import type { PandocProblem } from './types';

type System = Pick<PandocSystemPort, 'findProgram' | 'platform'>;
type PackageManager = keyof typeof INSTALL_COMMANDS;

const PANDOC_URL = 'https://pandoc.org/installing.html';
const OBSIDIAN_PDF_HINT = 'Obsidian’s own “Export to PDF” needs no LaTeX.';

/** XeLaTeX is in all of these, and `xeCJK`, except in BasicTeX. */
const INSTALL_COMMANDS = {
    winget: { pandoc: 'winget install --exact --id JohnMacFarlane.Pandoc', latex: 'winget install --exact --id MiKTeX.MiKTeX' },
    brew: { pandoc: 'brew install pandoc', latex: 'brew install --cask basictex' },
    apt: { pandoc: 'sudo apt install pandoc', latex: 'sudo apt install texlive-xetex lmodern' },
    dnf: {
        pandoc: 'sudo dnf install pandoc',
        latex: 'sudo dnf install texlive-collection-xetex texlive-collection-latexrecommended'
    },
    pacman: {
        pandoc: 'sudo pacman -S pandoc-cli',
        latex: 'sudo pacman -S texlive-xetex texlive-latexrecommended texlive-fontsrecommended'
    },
    zypper: {
        pandoc: 'sudo zypper install pandoc-cli',
        latex: 'sudo zypper install texlive-collection-xetex texlive-collection-latexrecommended'
    }
};
const LINUX_MANAGERS: PackageManager[] = ['apt', 'dnf', 'pacman', 'zypper'];

/** The distribution of LaTeX which suits a newcomer. */
const LATEX: Record<PandocPlatformInfo['os'], { text: string; url: string }> = {
    windows: { text: 'We recommend MiKTeX, a download of about 140 MB.', url: 'https://miktex.org/download' },
    mac: {
        text: 'We recommend BasicTeX, a download of about 140 MB.',
        url: 'https://www.tug.org/mactex/morepackages.html'
    },
    linux: {
        text: 'We recommend TeX Live from the packages of your system, a download of about 300 MB.',
        url: 'https://www.tug.org/texlive/'
    },
    unknown: { text: 'We recommend TeX Live.', url: 'https://www.tug.org/texlive/' }
};

const FONT_STEPS: Record<PandocPlatformInfo['os'], string> = {
    windows: 'To install a font, unpack it if it is a .zip file, right-click the font and choose “Install for all users”.',
    mac: 'To install a font, unpack it if it is a .zip file, double-click the font, and press “Install” in Font Book.',
    linux: 'To install a font, unpack it if it is a .zip file, and copy the font into the folder ~/.local/share/fonts.',
    unknown: 'Install them like any other font.'
};

export async function describeMissingPandoc(system: System, env?: Record<string, string>): Promise<PandocProblem> {
    return {
        id: 'pandoc-missing',
        title: 'Pandoc is needed to export.',
        explanation: 'It is free, and takes about a minute to install.',
        actions: ['get-pandoc', 'check-again', 'locate-pandoc'],
        url: PANDOC_URL,
        installCommand: await findInstallCommand(system, 'pandoc', env)
    };
}

/** `reason` says why the LaTeX which is installed is not enough. */
export async function describeMissingLatex(
    system: System,
    env?: Record<string, string>,
    reason?: string
): Promise<PandocProblem> {
    const { text, url } = LATEX[system.platform().os];

    return {
        id: 'latex-missing',
        title: 'PDF export needs LaTeX, a free typesetting program.',
        explanation: [reason, text].filter(Boolean).join(' '),
        actions: ['get-latex', 'check-again'],
        url,
        installCommand: await findInstallCommand(system, 'latex', env),
        hint: OBSIDIAN_PDF_HINT
    };
}

export function describeMissingFont({ script, sample }: PdfFontChoice, { os }: PandocPlatformInfo): PandocProblem {
    return {
        id: 'font-missing',
        title: `A font for ${scriptInfo(script).name} is missing.`,
        explanation: `No installed font has the characters of “${sample}”. These fonts are free. ${FONT_STEPS[os]}`,
        actions: ['check-again'],
        links: freeFonts(script).map(({ name, url }) => ({ text: name, url })),
        hint: OBSIDIAN_PDF_HINT
    };
}

/** How to install the file of a LaTeX package, if we know it. */
export async function findPackageCommand(
    system: System,
    file: string,
    env?: Record<string, string>
): Promise<string | undefined> {
    const name = file.replace(/\.[^.]*$/, '').toLowerCase();
    // The name goes into a command which the user may run.
    if (!/^[a-z0-9-]+$/.test(name)) return undefined;
    // TeX Live of Linux distributions gets its packages from them.
    if (system.platform().os !== 'linux') {
        return system.platform().os === 'mac' ? `sudo tlmgr install ${TLMGR_NAMES[name] ?? name}` : undefined;
    }
    const manager = await findPackageManager(system, env);
    if (manager === 'dnf' || manager === 'zypper') return `sudo ${manager} install 'tex(${name}.sty)'`;
    if (manager === 'apt') return `sudo apt install ${APT_NAMES[name] ?? 'texlive-latex-extra'}`;
    return manager === 'pacman' ? `sudo pacman -S ${PACMAN_NAMES[name] ?? 'texlive-latexextra'}` : undefined;
}

const TLMGR_NAMES: Record<string, string> = { 'luatexja-fontspec': 'luatexja', ctexhook: 'ctex' };
const APT_NAMES: Record<string, string> = {
    'luatexja-fontspec': 'texlive-lang-japanese',
    'unicode-math': 'texlive-latex-recommended',
    ctex: 'texlive-lang-chinese',
    lmodern: 'lmodern',
    soul: 'texlive-plain-generic',
    'lua-ul': 'texlive-luatex',
    selnolig: 'texlive-luatex',
    xecjk: 'texlive-xetex'
};
const PACMAN_NAMES: Record<string, string> = {
    'luatexja-fontspec': 'texlive-langjapanese',
    'unicode-math': 'texlive-latexrecommended',
    ctex: 'texlive-langchinese',
    lmodern: 'texlive-fontsrecommended',
    soul: 'texlive-plaingeneric',
    'lua-ul': 'texlive-luatex',
    selnolig: 'texlive-luatex',
    xecjk: 'texlive-xetex'
};

async function findInstallCommand(
    system: System,
    program: 'pandoc' | 'latex',
    env?: Record<string, string>
): Promise<string | undefined> {
    const manager = await findPackageManager(system, env);
    return manager && INSTALL_COMMANDS[manager][program];
}

async function findPackageManager(system: System, env?: Record<string, string>): Promise<PackageManager | undefined> {
    const { os } = system.platform();
    // It comes with Windows, where its file is a link that programs cannot check.
    if (os === 'windows') return 'winget';
    const managers: PackageManager[] = os === 'mac' ? ['brew'] : os === 'linux' ? LINUX_MANAGERS : [];
    for (const manager of managers) {
        if (await system.findProgram(manager, env?.PATH)) return manager;
    }
    return undefined;
}

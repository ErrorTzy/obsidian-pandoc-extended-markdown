import { freeFonts } from '../pdf/knownFonts';
import { scriptInfo } from '../pdf/scripts';
import type { PandocPlatformInfo, PandocSystemPort } from '../ports';
import type { PdfFontChoice } from '../pdf/pdfFonts';
import type { PandocProblem } from './types';

type System = Pick<PandocSystemPort, 'findProgram' | 'platform'>;
type LatexGuide = Pick<PandocProblem, 'explanation' | 'url' | 'installCommand'>;
type PackageManager = keyof typeof INSTALL_COMMANDS;

const PANDOC_URL = 'https://pandoc.org/installing.html';
const OBSIDIAN_PDF_HINT = 'Obsidian’s own “Export to PDF” needs no LaTeX.';

/**
 * XeLaTeX is in all of these, and `xeCJK`, except in BasicTeX. Debian and Arch have the program of
 * LuaLaTeX in them too, but its packages in one of their own.
 */
const INSTALL_COMMANDS = {
    winget: { pandoc: 'winget install --exact --id JohnMacFarlane.Pandoc', latex: 'winget install --exact --id MiKTeX.MiKTeX' },
    brew: { pandoc: 'brew install pandoc', latex: 'brew install --cask basictex' },
    apt: { pandoc: 'sudo apt install pandoc', latex: 'sudo apt install texlive-xetex texlive-luatex lmodern' },
    dnf: {
        pandoc: 'sudo dnf install pandoc',
        latex: 'sudo dnf install texlive-collection-xetex texlive-collection-latexrecommended'
    },
    pacman: {
        pandoc: 'sudo pacman -S pandoc-cli',
        latex: 'sudo pacman -S texlive-xetex texlive-luatex texlive-latexrecommended texlive-fontsrecommended'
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

/** Every Flatpak has this file. It names the runtime, and the extension with TeX Live has the version of it. */
const FLATPAK_INFO = '/.flatpak-info';
const FLATPAK_RUNTIME = /^runtime=runtime\/[^/\n]+\/[^/\n]+\/([\w.-]+)[ \t]*$/m;
const FLATPAK_TEXLIVE = 'org.freedesktop.Sdk.Extension.texlive';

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
    system: System & Pick<PandocSystemPort, 'readText'>,
    env?: Record<string, string>,
    reason?: string
): Promise<PandocProblem> {
    const { os } = system.platform();
    const { text, url } = LATEX[os];
    const guide = (os === 'linux' ? await describeFlatpakLatex(system) : undefined) ??
        { explanation: text, url, installCommand: await findInstallCommand(system, 'latex', env) };

    return {
        id: 'latex-missing',
        title: 'PDF export needs LaTeX, a free typesetting program.',
        actions: ['get-latex', 'check-again'],
        ...guide,
        explanation: [reason, guide.explanation].filter(Boolean).join(' '),
        hint: OBSIDIAN_PDF_HINT
    };
}

/** The Flatpak of Obsidian does not see the programs of the system, so that their packages do not help. */
async function describeFlatpakLatex({ readText }: Pick<PandocSystemPort, 'readText'>): Promise<LatexGuide | undefined> {
    const info = await readText(FLATPAK_INFO).catch(() => '');
    if (!info.includes('[Application]')) return undefined;
    const version = FLATPAK_RUNTIME.exec(info)?.[1];

    return {
        explanation: 'Obsidian is installed as a Flatpak, which cannot use the LaTeX of the system. ' +
            'Install TeX Live for Flatpak, a large download, and start Obsidian again.',
        url: `https://github.com/flathub/${FLATPAK_TEXLIVE}`,
        installCommand: `flatpak install flathub ${FLATPAK_TEXLIVE}${version ? `//${version}` : ''}`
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

/** A file of LaTeX with a name which can go into a command that the user may run. */
const LATEX_FILE = /^([A-Za-z0-9-]+)\.([a-z]+)$/;

/** How to install a file of LaTeX, such as `soul.sty`, if we know it. A wrong command is worse than none. */
export async function findPackageCommand(
    system: System,
    file: string,
    env?: Record<string, string>
): Promise<string | undefined> {
    const [, baseName, extension] = LATEX_FILE.exec(file) ?? [];
    if (!baseName) return undefined;
    const name = baseName.toLowerCase();
    const { os } = system.platform();
    // Only a package of TeX Live is often named like its file. For other files, it can search.
    if (os === 'mac') {
        return extension === 'sty' ? `sudo tlmgr install ${TLMGR_NAMES[name] ?? name}` : `tlmgr search --global --file /${file}`;
    }
    // TeX Live of Linux distributions gets its packages from them.
    if (os !== 'linux') return undefined;
    const manager = await findPackageManager(system, env);
    // Their packages say which files they have.
    if (manager === 'dnf' || manager === 'zypper') return `sudo ${manager} install 'tex(${file})'`;
    if (extension !== 'sty' || (manager !== 'apt' && manager !== 'pacman')) return undefined;
    const packageName = (manager === 'apt' ? APT_NAMES : PACMAN_NAMES)[name];
    return packageName && `sudo ${manager === 'apt' ? 'apt install' : 'pacman -S'} ${packageName}`;
}

const TLMGR_NAMES: Record<string, string> = { 'luatexja-fontspec': 'luatexja', ctexhook: 'ctex' };
const APT_NAMES: Record<string, string> = {
    'luatexja-fontspec': 'texlive-lang-japanese',
    'unicode-math': 'texlive-latex-recommended',
    ctex: 'texlive-lang-chinese',
    lmodern: 'lmodern',
    soul: 'texlive-plain-generic',
    'lua-ul': 'texlive-luatex',
    luaotfload: 'texlive-luatex',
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
    luaotfload: 'texlive-luatex',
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

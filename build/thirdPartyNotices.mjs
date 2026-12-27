// Makes THIRD-PARTY-NOTICES.md from the list of the files which esbuild puts into `main.js`, so that it names
// all works of others in it. `npm run notices` writes it, and `npm run build` fails if it is out of date.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.md';

const PACKAGE_PATH = /^.*node_modules\/((?:@[^/]+\/)?[^/]+)\/(.*)$/;
/** The work of the authors of the plugin, under its own license. */
const OWN_FILES = /^(?:src|lua_filter|build)\//;
const LICENSE_FILE = /^(?:licen[sc]e|copying|notice)/i;
/** The licenses themselves have a line of the Free Software Foundation, which is not an author of the work. */
const COPYRIGHT_LINE = /^[\s#>*-]*(copyright\b(?!.*free software foundation).*\d{4}.*)$/gim;
const FENCE = '~~~~';

/** Packages which the file of another package has inside, where esbuild does not see them. */
const INSIDE = {
    jszip: ['immediate', 'lie', 'pako', 'setimmediate'],
};
/** Packages which a package asks for and which are not in the bundle. */
const LEFT_OUT = {
    jszip: { 'readable-stream': 'its build for browsers has an empty module instead' },
    pptxviewjs: { 'chart.js': 'build/chartStub.js is there instead' },
};
/** Which license the plugin uses of a package which offers several. */
const USED_LICENSE = {
    jszip: 'MIT',
};

/**
 * What is in the bundle and comes from no package. `files` are the paths which esbuild names, and `inside`
 * works which those files contain, each with `proof`: a text of them, so that the build fails if they are gone.
 */
const WORKS = [
    {
        name: 'reveal.js',
        files: /^reveal\/(?!fonts\/)/,
        version: readRevealVersion,
        license: 'MIT',
        source: 'https://github.com/hakimel/reveal.js',
        licenseFile: 'reveal/LICENSE',
        note: 'The script, its styles, the themes and the plugins `notes`, `search` and `zoom`, which the plugin ' +
            'writes next to web slides. `reveal/README.md` says how they differ from the package.',
        inside: [
            {
                name: 'fitty',
                version: '2.4 (inside the script of reveal.js)',
                license: 'MIT',
                source: 'https://github.com/rikschennink/fitty',
                licenseFile: 'build/licenses/fitty.txt',
                proof: ['reveal/reveal.js.txt', 'observeMutations'],
            },
            {
                name: 'marked',
                version: '17 (inside the plugin `notes` of reveal.js)',
                license: 'MIT',
                source: 'https://github.com/markedjs/marked',
                licenseFile: 'build/licenses/marked.md',
                proof: ['reveal/notes.js.txt', 'github.com/markedjs/marked'],
            },
        ],
    },
    {
        name: 'Source Sans Pro',
        files: /^reveal\/fonts\/source-sans-pro\.css$/,
        version: 'as in reveal.js',
        license: 'OFL-1.1',
        source: 'https://github.com/adobe-fonts/source-sans',
        licenseFile: 'reveal/fonts/source-sans-pro-LICENSE',
        note: 'A font of some themes of reveal.js.',
    },
    {
        name: 'League Gothic',
        files: /^reveal\/fonts\/league-gothic\.css$/,
        version: 'as in reveal.js',
        license: 'OFL-1.1',
        source: 'https://github.com/theleagueof/league-gothic',
        licenseFile: 'build/licenses/league-gothic.md',
        note: 'A font of some themes of reveal.js.',
    },
    {
        name: 'Citation styles of the Citation Style Language project',
        files: /^(?:csl\/[^/]+\.csl|src\/pandoc\/metadata\/style-samples\.json)$/,
        version: 'see each style',
        license: 'CC-BY-SA-3.0',
        source: 'https://github.com/citation-style-language/styles',
        licenseFile: 'build/licenses/CC-BY-SA-3.0.txt',
        copyright: listStyles,
        note: 'The styles are unchanged. `style-samples.json` has a citation and an entry of each, made with Pandoc.',
    },
    {
        name: 'Pandoc User\u2019s Guide, section \u201cOptions\u201d',
        files: /^src\/pandoc\/metadata\/pandoc-options\.man\.txt$/,
        version: readPandocVersion,
        license: 'GPL-2.0-or-later',
        source: 'https://github.com/jgm/pandoc',
        licenseFile: 'build/licenses/GPL-2.0.txt',
        copyright: () => ['Copyright \u00a9 2006\u20132024 John MacFarlane'],
        note: 'The text of `man pandoc` about the options, which the plugin shows next to each option. ' +
            'Pandoc itself is not in the plugin.',
    },
];

/** The text of THIRD-PARTY-NOTICES.md for a build with this metafile. */
export function makeNotices(metafile, root = '.') {
    const read = path => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
    const inputs = Object.keys(metafile.inputs).map(path => path.replaceAll('\\', '/'));
    const entries = [...describePackages(inputs, root, read), ...describeWorks(inputs, root, read)];

    return [
        '# Third-party notices',
        '',
        '`main.js` of this plugin contains the works below, each under its own license. All else in it is the work of',
        'the authors of the plugin, under the license in [LICENSE](LICENSE).',
        '',
        `\`npm run notices\` makes this file from the list of the files which the build puts into \`main.js\`
(\`build/thirdPartyNotices.mjs\`), and the build fails if it is out of date. Do not edit it.`,
        '',
        '| Work | Version | License |',
        '| --- | --- | --- |',
        ...entries.map(({ name, version, license }) => `| ${name} | ${version} | ${license} |`),
        '',
        ...entries.flatMap(describeEntry),
    ].join('\n');
}

function describeEntry({ name, version, license, copyright, source, where, note, licenseText }) {
    return [
        `## ${name}`,
        '',
        `- Version: ${version}`,
        `- License: ${license}`,
        ...copyright.map(line => `- ${line.replace(/</g, '\\<')}`),
        `- Source: ${source}`,
        `- In \`main.js\`: ${where}`,
        ...(note ? ['', note] : []),
        '',
        FENCE,
        licenseText.trim(),
        FENCE,
        '',
    ];
}

/** The packages of the bundle, and those inside them, by name. */
function describePackages(inputs, root, read) {
    const found = new Map();
    for (const path of inputs) {
        const [, name, file] = PACKAGE_PATH.exec(path) ?? [];
        if (name) found.set(name, [...(found.get(name)?.files ?? []), `node_modules/${name}/${file}`]);
    }
    const entries = new Map([...found].map(([name, files]) => [name, files.map(file => `\`${file}\``).join(', ')]));
    const queue = [...found.keys()].map(name => ({ name, host: name }));
    for (const { name, host } of queue) {
        const { dependencies = {}, peerDependencies = {} } = JSON.parse(read(`node_modules/${name}/package.json`));
        for (const dependency of Object.keys({ ...dependencies, ...peerDependencies })) {
            if (entries.has(dependency) || LEFT_OUT[name]?.[dependency]) continue;
            if (!INSIDE[host]?.includes(dependency)) {
                throw new Error(`${name} asks for ${dependency}, which esbuild did not put into main.js. ` +
                    'Say in INSIDE or LEFT_OUT of build/thirdPartyNotices.mjs where it is.');
            }
            entries.set(dependency, `inside the file of ${host}`);
            queue.push({ name: dependency, host });
        }
    }

    return [...entries].sort(([a], [b]) => a.localeCompare(b)).map(([name, where]) => describePackage(name, where, root, read));
}

function describePackage(name, where, root, read) {
    const folder = `node_modules/${name}`;
    const { version, license, homepage, repository } = JSON.parse(read(`${folder}/package.json`));
    const licenseFiles = readdirSync(join(root, folder)).filter(file => LICENSE_FILE.test(file)).sort();
    if (!licenseFiles.length || typeof license !== 'string') {
        throw new Error(`${folder} does not say its license. Add it to WORKS in build/thirdPartyNotices.mjs with a file of its license.`);
    }
    const licenseText = licenseFiles.map(file => read(`${folder}/${file}`)).join('\n\n');
    const address = (typeof repository === 'string' ? repository : repository?.url) ?? homepage ?? '';
    // `owner/name` means a repository at GitHub.
    const url = /^[\w.-]+\/[\w.-]+$/.test(address) ? `https://github.com/${address}` : address;

    return {
        name,
        version,
        license: USED_LICENSE[name] ? `${license}, used under ${USED_LICENSE[name]}` : license,
        copyright: findCopyright(licenseText, folder),
        source: url.replace(/^git\+|^git:(?=\/\/)|\.git$/g, match => (match === 'git:' ? 'https:' : '')) ||
            `https://www.npmjs.com/package/${name}`,
        where,
        licenseText,
    };
}

/** The works without a package. Fails for a file of the bundle which is of no work and not of the plugin. */
function describeWorks(inputs, root, read) {
    const others = inputs.filter(path => !PACKAGE_PATH.test(path));
    const unknown = others.find(path => !WORKS.some(({ files }) => files.test(path)) && !OWN_FILES.test(path));
    if (unknown) {
        throw new Error(`main.js has ${unknown}, which ${NOTICES_FILE} does not know. Add it to WORKS in build/thirdPartyNotices.mjs.`);
    }

    return WORKS.flatMap(work => {
        const files = others.filter(path => work.files.test(path)).sort();
        if (!files.length) return [];
        const where = files.length > 3 ? `${files.length} files, such as \`${files[0]}\`` : files.map(file => `\`${file}\``).join(', ');
        const inside = (work.inside ?? []).map(part => {
            const [file, text] = part.proof;
            if (!read(file).includes(text)) {
                throw new Error(`${file} has no "${text}" any more, by which the build knows that ${part.name} is inside. ` +
                    'Check what the file contains, and update WORKS in build/thirdPartyNotices.mjs.');
            }
            return describeWork(part, `inside \`${file}\``, files, read);
        });
        return [describeWork(work, where, files, read), ...inside];
    });
}

function describeWork(work, where, files, read) {
    const licenseText = read(work.licenseFile);
    return {
        name: work.name,
        version: typeof work.version === 'function' ? work.version(read) : work.version,
        license: work.license,
        copyright: work.copyright ? work.copyright(files, read) : findCopyright(licenseText, work.licenseFile),
        source: work.source,
        where,
        note: work.note,
        licenseText,
    };
}

function findCopyright(licenseText, file) {
    const lines = Array.from(licenseText.matchAll(COPYRIGHT_LINE), ([, line]) => line.trim());
    if (!lines.length) throw new Error(`${file} names no holder of the copyright. Give one in build/thirdPartyNotices.mjs.`);
    return [...new Set(lines)];
}

/** The version which `reveal/README.md` names, if the script is of this version. */
function readRevealVersion(read) {
    const version = /\[reveal\.js\]\([^)]*\) (\d+\.\d+\.\d+)/.exec(read('reveal/README.md'))?.[1];
    if (!version || !read('reveal/reveal.js.txt').includes(`\`${version}\``)) {
        throw new Error('reveal/README.md does not name the version of reveal/reveal.js.txt.');
    }
    return version;
}

function readPandocVersion(read) {
    const version = /those of Pandoc (\d+(?:\.\d+)+)/.exec(read('src/pandoc/core/catalog/bundledCatalog.ts'))?.[1];
    if (!version) {
        throw new Error('src/pandoc/core/catalog/bundledCatalog.ts does not say of which Pandoc the options are ("those of Pandoc 3.14").');
    }
    return version;
}

/** Title, version, authors and rights of each style, as the style says them. */
function listStyles(files, read) {
    return files.filter(file => file.endsWith('.csl')).map(file => {
        const info = /<info>[\s\S]*?<\/info>/.exec(read(file))?.[0] ?? '';
        const first = tag => new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`).exec(info)?.[1].trim();
        const names = Array.from(info.matchAll(/<(?:author|contributor)>\s*<name>([^<]*)<\/name>/g), ([, name]) => name.trim());
        if (!first('title') || !first('rights')?.includes('Attribution-ShareAlike 3.0')) {
            throw new Error(`${file} has no title, or another license than CC BY-SA 3.0. Update WORKS in build/thirdPartyNotices.mjs.`);
        }
        return `\`${file}\`: ${first('title')}, updated ${first('updated')?.slice(0, 10)}` +
            `${names.length ? `, by ${names.join(', ')}` : ''}. ${first('rights')}.`;
    });
}

export function areNoticesCurrent(metafile, root = '.') {
    const path = join(root, NOTICES_FILE);
    return existsSync(path) && readFileSync(path, 'utf8') === makeNotices(metafile, root);
}

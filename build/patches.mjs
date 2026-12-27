// Code which the build takes out of works of others, because the review of the Obsidian community directory
// rejects it in `main.js`, and because the plugin never runs it. The files themselves stay as their authors made them.

/** Each `code` must be in the file exactly once, and the build fails if a new version of the file has another. */
const PATCHES = [
    {
        file: /(?:^|\/)node_modules\/jszip\/dist\/jszip\.min\.js$/,
        changes: [
            {
                // immediate: a timer for Internet Explorer, by a script element. The timer which follows it is enough.
                code: '"document"in t&&"onreadystatechange"in t.document.createElement("script")?function(){' +
                    'var e=t.document.createElement("script");e.onreadystatechange=function(){u(),e.onreadystatechange=null,' +
                    'e.parentNode.removeChild(e),e=null},t.document.documentElement.appendChild(e)}:function(){setTimeout(u,0)}',
                replacement: 'function(){setTimeout(u,0)}',
            },
            {
                // setimmediate: the same.
                code: 'l&&"onreadystatechange"in l.createElement("script")?(s=l.documentElement,function(e){' +
                    'var t=l.createElement("script");t.onreadystatechange=function(){c(e),t.onreadystatechange=null,' +
                    's.removeChild(t),t=null},s.appendChild(t)}):function(e){setTimeout(c,0,e)}',
                replacement: 'function(e){setTimeout(c,0,e)}',
            },
            {
                // setimmediate: runs a text as code. JSZip only passes functions. Node throws an error here too.
                code: '"function"!=typeof e&&(e=new Function(""+e));',
                replacement: 'if("function"!=typeof e)throw new TypeError("setImmediate needs a function");',
            },
        ],
    },
    {
        file: /(?:^|\/)reveal\/reveal\.js\.txt$/,
        changes: [
            {
                // Loads the scripts of the option `dependencies`, which reveal.js has replaced with `plugins`, and
                // which the templates of Pandoc do not use. Without them, the slides start all the same.
                code: 've=(e,t)=>{let n=document.createElement(`script`);n.type=`text/javascript`,n.async=!1,n.defer=!1,' +
                    'n.src=e,typeof t==`function`&&(n.onload=e=>{e.type===`load`&&(n.onload=n.onerror=null,t())},' +
                    'n.onerror=e=>{n.onload=n.onerror=null,t(Error(`Failed loading script: `+n.src+`\n`+e))});' +
                    'let r=document.querySelector(`head`);r&&r.insertBefore(n,r.lastChild)}',
                replacement: 've=(e,t)=>{console.warn(`This reveal.js does not load dependencies: `+e),typeof t==`function`&&t()}',
            },
        ],
    },
];

/** The files which `applyPatches` changes, for `onLoad` of esbuild. */
export const PATCHED_FILES = /[\\/](?:jszip[\\/]dist[\\/]jszip\.min\.js|reveal[\\/]reveal\.js\.txt)$/;

/** The text of a file as it is in the bundle: `source` without the code above. */
export function applyPatches(path, source) {
    const changes = PATCHES.find(({ file }) => file.test(path.replaceAll('\\', '/')))?.changes ?? [];
    return changes.reduce((text, { code, replacement }) => {
        const parts = text.split(code);
        if (parts.length !== 2) {
            throw new Error(`${path} has ${parts.length - 1} places with the code "${code.slice(0, 60)}\u2026", and not one. ` +
                'Read what the new version does there, and update build/patches.mjs.');
        }
        return parts.join(replacement);
    }, source);
}

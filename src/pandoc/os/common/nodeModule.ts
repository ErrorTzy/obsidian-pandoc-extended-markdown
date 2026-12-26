type NodeRequire = (moduleName: string) => unknown;
type DesktopModuleName = 'child_process' | 'crypto' | 'electron' | 'fs' | 'os';

interface NodeRequireHost {
    require?: NodeRequire;
    window?: {
        require?: NodeRequire;
    };
}

export async function importDesktopModule<T>(moduleName: DesktopModuleName): Promise<T> {
    const requireFn = getNodeRequire();
    if (requireFn) {
        return requireFn(moduleName) as T;
    }

    return importDesktopModuleFallback<T>(moduleName);
}

function getNodeRequire(): NodeRequire | undefined {
    const host = globalThis as typeof globalThis & NodeRequireHost;

    return host.require ?? host.window?.require;
}

/** Pandoc, checksums, exported files, and temporary previews need these, all of them only on desktop. */
function importDesktopModuleFallback<T>(moduleName: DesktopModuleName): Promise<T> {
    switch (moduleName) {
        case 'child_process':
            return import('child_process') as Promise<T>;
        case 'crypto':
            return import('crypto') as Promise<T>;
        case 'electron':
            return import('electron') as Promise<T>;
        case 'fs':
            return import('fs') as Promise<T>;
        case 'os':
            return import('os') as Promise<T>;
    }
}

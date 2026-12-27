interface DesktopModules {
    child_process: typeof import('child_process');
    electron: typeof import('electron');
    fs: typeof import('fs');
    os: typeof import('os');
}

interface DesktopWindow {
    require?: (moduleName: string) => unknown;
}

/**
 * Loads a module of Node or Electron with the `require` which Obsidian has on desktop. Mobile has
 * neither, and nothing calls this there: `registerPandocExportCommands()` adds no commands on mobile and
 * `renderPandocExportSettingsSection()` no settings, and only these two lead to the code in `os/`.
 * Call it where a module is used and not when a file is loaded, so that the plugin starts without Node.
 */
export function loadDesktopModule<Name extends keyof DesktopModules>(name: Name): DesktopModules[Name] {
    const load = (window as DesktopWindow).require;
    if (!load) throw new Error('The export with Pandoc needs the desktop app of Obsidian.');

    return load(name) as DesktopModules[Name];
}

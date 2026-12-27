const realRequire = window.require;

/**
 * Lets the code in `os/` load `fakes` in place of modules of Node, such as `{ os: { tmpdir } }`. What a
 * fake lacks comes from the real module. Call `restoreNodeModules()` after the test.
 */
export function fakeNodeModules(fakes: Record<string, object>): void {
    window.require = ((name: string) => {
        const real = realRequire(name) as object;
        return name in fakes ? { ...real, ...fakes[name] } : real;
    }) as NodeJS.Require;
}

export function restoreNodeModules(): void {
    window.require = realRequire;
}

/** The ID of a process which has ended. */
export function endedProcessId(): number {
    const { spawnSync } = realRequire('child_process') as typeof import('child_process');
    return spawnSync(process.execPath, ['-e', '']).pid;
}

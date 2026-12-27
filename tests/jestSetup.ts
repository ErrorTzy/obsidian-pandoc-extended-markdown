/**
 * Obsidian on desktop has the `require` of Node on its window, and the export with Pandoc loads the
 * modules of Node with it. Specs which run without a DOM get the globals of Node as their window.
 */
const host = globalThis as { window?: unknown };
host.window ??= globalThis;
window.require = require;

// Imports a text file as a string, like the text loader in esbuild.config.mjs.
module.exports = {
    process: text => ({
        code: `module.exports = { __esModule: true, default: ${JSON.stringify(text)} };`
    })
};

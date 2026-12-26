/**
 * What the automated review of the Obsidian community directory checks in `styles.css`. `npm run lint:obsidian`
 * runs it. The generic rules which the shared configuration extends are left out, as the review has none of them.
 */
import obsidian from 'stylelint-config-obsidianmd';

const FEATURE_RULE = 'plugin/no-unsupported-browser-features';
const [, featureOptions] = obsidian.rules[FEATURE_RULE];

export default {
    plugins: obsidian.plugins,
    ignoreDisables: true,
    rules: {
        ...obsidian.rules,
        // The Electron version of the oldest Obsidian which `minAppVersion` allows.
        [FEATURE_RULE]: [true, { ...featureOptions, browsers: ['electron >= 25'] }],
    },
};

/**
 * What the automated review of the Obsidian community directory checks in `styles.css`. `npm run lint:obsidian`
 * runs it. It is the configuration which Obsidian publishes, with the generic rules of `stylelint-config-standard`
 * which that one extends.
 */
import obsidian from 'stylelint-config-obsidianmd';

const FEATURE_RULE = 'plugin/no-unsupported-browser-features';
const [, featureOptions] = obsidian.rules[FEATURE_RULE];

export default {
    extends: ['stylelint-config-obsidianmd'],
    // Stricter than the review: a comment in the stylesheet cannot switch a rule off.
    ignoreDisables: true,
    rules: {
        // The Electron version of the oldest Obsidian which `minAppVersion` allows.
        [FEATURE_RULE]: [true, { ...featureOptions, browsers: ['electron >= 25'] }],
    },
};

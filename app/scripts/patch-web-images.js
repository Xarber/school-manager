// SPDX-License-Identifier: AGPL-3.0-only
// React Native Web 0.21.4 renders both a wrapper and an invisible <img>.
// Keep a single accessible name. An explicit role owns it, otherwise the
// native image's alt text does. A generic div cannot carry an aria-label.
const apply = require("./native-source");

function labelImage(source) {
    return source
        .replace('"aria-label": ariaLabel,', '"aria-label": rest.role || rest.accessibilityRole ? ariaLabel : undefined,')
        .replace("alt: ariaLabel || '',", "alt: rest.role || rest.accessibilityRole ? '' : ariaLabel || '',");
}

apply("react-native-web/dist/exports/Image/index.js",
    "6cd96112719e76719cedef9ddd933ecfaae1340ccbea957e2fbb04c60e17a878",
    "f15ad98cfd3b3000f840d337fb5b74b5521fbd7c4ef4011537a8c06f216386c3", labelImage);

apply("react-native-web/dist/cjs/exports/Image/index.js",
    "c0614e4ecc8002b2d6ad354925c6ff7e45683375ab27961c915b833ffb502a19",
    "a5b1e305b154f1095a689b21cc207c26dc767a9de709c5383678ddc074e0708c", labelImage);

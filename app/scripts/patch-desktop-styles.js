// SPDX-License-Identifier: AGPL-3.0-only
// Tauri gives expo-reset a fresh nonce in each window. Share it only with
// these reviewed style writers. Ordinary browser pages have no nonce.
const apply = require("./native-source");

const nonce = 'document.getElementById("expo-reset")?.nonce || undefined';

function animations(source) {
    return source.replace("  document.head.appendChild(predefinedAnimationsStyleTag);", [
        "  const nonce = " + nonce + ";",
        "  if (nonce) {",
        "    predefinedAnimationsStyleTag.nonce = nonce;",
        "    customAnimationsStyleTag.nonce = nonce;",
        "  }",
        "  document.head.appendChild(predefinedAnimationsStyleTag);",
    ].join("\n"));
}

function viewport(source) {
    return source.replace("style.id = id;", "style.id = id;\n            const nonce = " + nonce +
        ";\n            if (nonce) style.nonce = nonce;");
}

function hover(source) {
    return source.replace("href: CLASS_NAME,", 'href: CLASS_NAME,\n                nonce: typeof document === "undefined" ? undefined : ' + nonce + ",");
}

function capture(source) {
    return source.replace(/^( +)useCORS: true,/m, "$&\n$1cspNonce: " + nonce + ",");
}

function image(source) {
    return source.replace(/^( +)styleTag.textContent = style;/m,
        "$1const nonce = " + nonce + ";\n$1if (nonce) styleTag.nonce = nonce;\n$&");
}

apply("expo-image/src/web/imageStyles.tsx",
    "a9c536bd3f150379d9bdf7c612d2c4a2547aa395ae3865c814ad6e65923b668f",
    "f97c4553a7b8f61fe694bbe4e6c457c08746902454208cdf56a3ee3b7cf3ddeb", image);

apply("expo-image/build/web/imageStyles.js",
    "13ba59b1af9a328e5ad28b38ca9df3aec92cd2acbba74e5bf0f692d71c86af3c",
    "bda853eba4474e9129e2565f0e296bb8554e062f1ef1f9fe67152a9fc644533b", image);

apply("react-native-reanimated/src/layoutReanimation/web/domUtils.ts",
    "459eb01b58bf231e05574f206e0a8dbfd00f28f17746ade1805e029caabd1b93",
    "3c4215ae2ed447a846745eb2f4db4ad6baffc93dede9938cb652e6fdc48b378d", animations);

apply("react-native-reanimated/lib/module/layoutReanimation/web/domUtils.js",
    "5ba2c4006245ff1b3a9cafd6430f60a01d6f74693ff47b74e60285531984e3b0",
    "496dcc4b797267d4653d2be0c7636adcc3ca07b12477cffcb27273fea5d79f6f", animations);

apply("expo-router/build/react-navigation/stack/views/Stack/CardContent.js",
    "72b9c1b166d14d7f2d26e2d0614168376f3338844979992a04c94b68dbc71d4c",
    "e15645d355eb771527a8cf8c8008e9850d454585536741522b7a932a54cc2f0d", viewport);

apply("expo-router/build/react-navigation/elements/PlatformPressable.js",
    "d2b767ff360e549894fe9d2acf0bdbb7556b09426bf25f0d2148ef9e5c802c38",
    "a4074c4519533c2d0e8c34ba3ff8f7fd971bab5bf8c5814a9e7187416e8e87d4", hover);

apply("react-native-view-shot/src/RNViewShot.web.ts",
    "743c12f92f35576175a8ed9ce9122314b2851a7b3d009f1ca4a638f112beb15c",
    "862dcc1f1042150529bc24c6bc9a03e66d795deda997ae92b2a83cfad87a1dfc", capture);

apply("react-native-view-shot/lib/RNViewShot.web.js",
    "4a9af336d0e8723414147d38a0ce5d0396dbaa1cb87778b3aa90920bc158c638",
    "d2450e760558385833699f6a362ab715f9c455df6dc94da1b697a2ba80931797", capture);

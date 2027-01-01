const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");

// Run the same TypeScript module used on-device with isolated platform APIs.
function load(file, storage = new Map(), modules = {}, globals = {}) {
    const source = readFileSync(join(__dirname, "..", file), "utf8");
    const { outputText } = ts.transpileModule(globalThis.__schoolInstrument?.(file, source) ?? source, {
        fileName: file,
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    const imports = {
        "@/constants/xcenter.json": require("../constants/xcenter.json"),
        "@react-native-async-storage/async-storage": {
            getItem: async key => storage.get(key) ?? null,
            setItem: async (key, value) => storage.set(key, value),
            removeItem: async key => storage.delete(key),
            getAllKeys: async () => [...storage.keys()],
            multiGet: async keys => keys.map(key => [key, storage.get(key) ?? null]),
            multiSet: async entries => entries.forEach(([key, value]) => storage.set(key, value)),
            multiRemove: async keys => keys.forEach(key => storage.delete(key)),
        },
        "expo-crypto": { randomUUID },
        "@/data/diagnostics": { trackRequest: () => undefined },
        "@/utils/desktop": { isDesktop: false },
        ...modules,
    };
    runInNewContext(outputText, { exports, __coverage__: globalThis.__coverage__, URL, Headers, Response, setTimeout, clearTimeout, console, ...globals,
        require: name => {
            if (name === "@/components/Typography" && !(name in imports)) {
                imports[name] = load("components/Typography.tsx", storage, {
                    react: require("react"), ...modules,
                }, globals);
            }
            if (name === "@/utils/previewAccess" && !(name in imports)) {
                imports[name] = load("utils/previewAccess.ts", storage, modules, globals);
            }
            if (name === "./storageTransactions" && !(name in imports)) {
                imports[name] = load("data/storageTransactions.ts", storage, modules, globals);
            }
            if (name === "./submissionFiles" && !(name in imports)) {
                imports[name] = load("data/submissionFiles.ts", storage, {
                    "@/utils/pendingMedia": {}, ...modules,
                }, globals);
            }
            if ((name === "./register" || name === "@/data/register") && !(name in imports)) {
                imports[name] = load("data/register.ts", storage, modules, globals);
            }
            if ((name === "./libraryDelivery" || name === "@/data/libraryDelivery") && !(name in imports)) {
                imports[name] = load("data/libraryDelivery.ts", storage, modules, { FormData, ...globals });
            }
            if (name === "./chatMedia" && !(name in imports)) {
                imports[name] = load("data/chatMedia.ts", storage, {
                    "./chat": load("data/chat.ts"), ...modules,
                }, { FormData, ...globals });
            }
            if (!(name in imports)) throw new Error("Missing test adapter for " + name);
            return imports[name];
        },
    }, { filename: file });
    return exports;
}

module.exports = load;

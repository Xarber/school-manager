const React = require("react");
const load = require("./load.cjs");

const origin = "https://api.school.example";
const managed = { userid: "student", token: "session-a", origin, active: true, xcenter: true };
const guest = { active: false, token: "" };
const json = (body, status = 200) => Response.json({ success: status < 400, ...body }, { status });

function school(initial = managed, platform = "android", modules = {}) {
    const storage = new Map();
    const secure = new Map();
    const listeners = new Set();
    const tasks = new Map();
    const registered = new Map();
    const requests = [];
    const network = { serverPath: origin };
    const connection = React.createContext(network);
    const dbpaths = { use: origin };
    const context = {
        storage, requests, network, tasks, registered, dbpaths,
        account: initial, user: { userInfo: { _id: initial.userid } },
        // A real connectivity change notifies subscribers even when the
        // surrounding list reused its children on the last render.
        withConnection: child => React.createElement(connection.Provider, { value: { ...network } }, child),
        group: { _id: "class-a", students: [{ _id: "student" }], teachers: ["teacher"] },
        respond: () => json({ error: "Unexpected request" }, 500),
        async foreground() { for (const listener of listeners) await listener("active"); },
    };
    const accountData = { useAccountData: () => ({ data: context.account }) };
    const userData = { useUserData: () => ({ data: context.user }) };
    const api = {
        async apiFetch(url, options) {
            const path = new URL(url).pathname;
            const body = typeof options.body === "string" ? JSON.parse(options.body) : options.body;
            const request = { ...options, path, body };
            requests.push(request);
            return context.respond(request);
        },
    };
    const adapters = {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": {
            Platform: { OS: platform },
            AppState: {
                currentState: "active",
                addEventListener(event, callback) {
                    listeners.add(callback);
                    return { remove: () => listeners.delete(callback) };
                },
            },
        },
        "expo-constants": { executionEnvironment: "standalone" },
        "expo-router": { useFocusEffect: callback => React.useEffect(callback, [callback]) },
        "expo-background-task": {
            BackgroundTaskResult: { Success: "success", Failed: "failed" },
            registerTaskAsync: async (name, settings) => registered.set(name, settings),
        },
        "expo-task-manager": {
            defineTask: (name, callback) => tasks.set(name, callback),
            isAvailableAsync: async () => true,
            isTaskRegisteredAsync: async name => registered.has(name),
        },
        "expo-secure-store": {
            getItemAsync: async key => secure.get(key) ?? null,
            setItemAsync: async (key, value) => secure.set(key, value),
            deleteItemAsync: async key => secure.delete(key),
        },
        "@/constants/i18n": { t: key => key, locale: "en" },
        "@/constants/NetworkContext": { useNetworkContext: () => React.useContext(connection) },
        "@/utils/apiFetch": api, "./apiFetch": api,
        "./AccountDataContext": accountData, "@/data/AccountDataContext": accountData,
        "./UserDataContext": userData, "@/data/UserDataContext": userData,
        "./ClassContext": { useClassData: () => ({ data: context.group, loading: false }) },
        "./db": { dbpaths }, "@/data/db": { dbpaths, defaultServer: origin },
        "./devMode": { devMode: false },
        "./serverProfiles": { restoreServer: async () => {} },
        ...modules,
    };
    const globals = { AbortController, queueMicrotask, setInterval, clearInterval, FormData, Error, TypeError };
    if (platform === "web") {
        const { JSDOM } = require("jsdom");
        globals.window = new JSDOM("", { url: "https://school.example/" }).window;
    }
    const read = (file, extra, platformGlobals) => load(file, storage, { ...adapters, ...extra }, { ...globals, ...platformGlobals });
    const include = (file, ...names) => {
        const module = read(file);
        for (const name of names) adapters[name] = module;
        return module;
    };
    const account = include("utils/accountStorage.ts", "@/utils/accountStorage", "./accountStorage");
    const local = include("data/localClass.ts", "@/data/localClass", "./localClass");
    include("constants/appearance.ts", "@/constants/appearance");
    const outbox = include("data/outbox.ts", "./outbox", "@/data/outbox");
    const sync = include("data/sync.ts", "./sync");
    include("data/recordReads.ts", "./recordReads");
    const manager = include("data/datamanager.ts", "./datamanager", "@/data/datamanager");
    const linked = include("data/linkedRecords.tsx", "./linkedRecords");
    const schoolApi = include("utils/useSchoolApi.ts", "./useSchoolApi", "@/utils/useSchoolApi");
    const keys = manager.DataManager;
    const changeAccount = async next => {
        context.account = next;
        await account.writeAccount(keys.accountData.app, next);
    };
    return Object.assign(context, { read, include, manager, linked, keys, local, sync, outbox,
        changeAccount, ready: changeAccount(initial), schoolApi, adapters });
}

module.exports = { school, managed, guest, origin, json };

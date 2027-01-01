const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");
const { schemeFor, accentColor, accents, palette, contrast, activeTheme, iconName, publicThemes } = load("constants/appearance.ts");

test("unsupported values follow the system and all original palettes can still render", () => {
    for (const scheme of ["light", "dark", "schoolmanager", "rainbow", "exams", "redgradient"]) {
        assert.equal(schemeFor(scheme, "dark"), scheme);
    }
    for (const broken of ["system", "blue", undefined, null, {}, "__proto__", "LIGHT"]) {
        assert.equal(schemeFor(broken, "light"), "light");
        assert.equal(schemeFor(broken, "dark"), "dark");
    }
});

test("custom colors normalize safely and preserve contrast for text and filled actions", () => {
    assert.equal(accentColor(" fF00BB "), "#ff00bb");
    for (const color of ["#fff", "ffffffaa", "rgb(0,0,0)", "__proto__", 0, "red", "#hg3456", null]) {
        assert.equal(accentColor(color), undefined);
    }
    const colors = [...Object.values(accents), "#000000", "#FFFFFF", "#fff000", "#eeeeef", "#003333", "#11ff22", "invalid"];
    for (const type of ["light", "dark"]) {
        const base = Object.freeze({ type, appThemeGradient: { colors: ["#000000", "#000000"] } });
        for (const accent of colors) {
            const changed = palette(base, { theme: "system", accent, tintBackground: true });
            for (const surface of type === "dark" ? ["#000000", "#0d0d0d", "#384e68"] : ["#ffffff", "#f2f2f2", "#dce1ea"]) {
                assert.ok(contrast(changed.fieldBorder, surface) >= 3);
                assert.ok(contrast(changed.link, surface) >= 3);
            }
            assert.ok(contrast(changed.primary, "#ffffff") >= 4.5);
            assert.ok(contrast(changed.link, type === "dark" ? "#384e68" : "#dce1ea") >= 4.5);
            const [start, end] = changed.appThemeGradient.colors;
            for (const background of [start, end]) {
                assert.ok(contrast(changed.link, background) >= 4.5);
                assert.ok(contrast(type === "dark" ? "#ffffff" : "#000000", background) >= 4.5);
            }
            assert.equal(palette(base, { theme: "exams", accent, tintBackground: true }).appThemeGradient, base.appThemeGradient);
        }
    }
});

test("all automatic launcher changes refer to configured native resources", () => {
    const { expo } = require("../app.json");
    const [, options] = expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-alternate-app-icons");
    assert.deepEqual(options.map(row => row.name).sort(), ["IconDefault", "IconExams", "IconRainbow", "IconRedgradient"]);
    for (const icon of options) {
        for (const file of [icon.ios.light, icon.ios.dark, icon.ios.tinted, icon.iosNew, icon.android.foregroundImage,
            icon.android.backgroundImage, icon.android.monochromeImage]) {
            assert.ok(require("node:fs").existsSync(require("node:path").resolve(__dirname, "..", file)), file);
        }
    }
});

test("old preferences grant no special access and assignments take priority over previously saved palettes", () => {
    assert.deepEqual([...publicThemes], ["system", "light", "dark", "schoolmanager"]);
    for (const scheme of [...publicThemes, "exams", "redgradient", "rainbow", null, undefined, "__proto__"]) {
        const personal = [...publicThemes, "exams"].includes(scheme) ? scheme : "system";
        assert.equal(activeTheme(scheme), personal);
        assert.equal(activeTheme(scheme, { name: "redgradient" }), personal);
        assert.equal(activeTheme(scheme, { name: "invalid" }), personal);
        assert.equal(activeTheme(scheme, { name: "redgradient", id: "red-one" }), "redgradient");
        assert.equal(activeTheme(scheme, { name: "rainbow" }), "rainbow");
    }
    assert.equal(iconName("rainbow"), "IconRainbow");
    assert.equal(iconName("exams"), "IconExams");
    assert.equal(iconName("redgradient"), "IconRedgradient");
    for (const value of [...publicThemes, undefined]) assert.equal(iconName(value), null);

    const { safe } = require("../scripts/ci/release-history");
    for (const name of ["Rainbow", "Arcobaleno", "ICONRAINBOW"]) assert.equal(safe("fix: " + name), "");
    for (const locale of ["en", "it"]) {
        const { management, ...publicStrings } = require("../locales/" + locale + ".json");
        assert.doesNotMatch(JSON.stringify(publicStrings), /rainbow|arcobaleno/i);
        assert.ok(management.theme.rainbow);
    }
    assert.doesNotMatch(JSON.stringify(require("../data/technicalNotes.json")), /rainbow|arcobaleno/i);
});

test("special gradients and their accents are unaffected by custom tints", () => {
    const { colors } = load("constants/colors.ts", new Map(), {
        "expo-router/react-navigation": {}, "expo-router": {}, "react-native": { Platform: { OS: "web" } },
    });
    for (const name of ["exams", "redgradient", "rainbow"]) {
        const base = colors[name];
        const plain = palette(base, { theme: name });
        const tinted = palette(base, { theme: name, tintBackground: true, accent: "#444455" });
        assert.deepEqual(plain, tinted);
        assert.equal(tinted.appThemeGradient, base.appThemeGradient);
        assert.ok(contrast(tinted.primary, "#ffffff") >= 4.5);
    }
    assert.equal(colors.rainbow.appThemeGradient.colors.length, 7);
});

for (const os of ["ios", "android"]) {
    test(os + " icon changes wait for account hydration, follow the active theme and reset after sign-out", async t => {
        const { school } = require("./schoolFixture.cjs");
        const mount = require("./render.cjs");
        const f = school(undefined, os);
        f.include("utils/appleIcon.ts", "@/utils/appleIcon");
        await f.ready;
        const changes = [];
        let scheme = "exams";
        let loading = true;
        let current = null;
        const setIcon = async name => {
            if (current !== name) changes.push(name);
            return current = name;
        };
        f.adapters["react-native"].NativeModules = { SchoolLauncher: { select: setIcon } };
        const { default: Launcher } = f.read("components/LauncherIcons.tsx", {
            "@/constants/useThemes": { useTheme: () => ({ scheme }) },
            "@/data/AccountDataContext": { useAccountData: () => ({ loading }) },
            "./SchoolControls": {},
            "expo-alternate-app-icons": {
                supportsAlternateIcons: true,
                getAppIconName: () => current,
                setAlternateAppIcon: setIcon,
            },
        });
        const view = await mount(t, Launcher);
        assert.equal(changes.length, 0);
        loading = false;
        await view.render();
        const state = f.adapters["react-native"].AppState;
        state.currentState = "background";
        scheme = "rainbow";
        await view.render();
        assert.deepEqual(changes, ["IconExams"]);
        state.currentState = "active";
        await view.act(f.foreground);
        await view.act(f.foreground);
        scheme = "redgradient";
        await view.render();
        scheme = "light";
        await view.render();
        assert.deepEqual(changes, ["IconExams", "IconRainbow", "IconRedgradient", null]);
    });
}

test("the browser tab follows the account without changing the shared installation", async t => {
    const mount = require("./render.cjs");
    let Launcher;
    let art = "regular";
    const view = await mount(t, () => {
        if (!document.querySelector("link[rel=manifest]")) {
            document.head.innerHTML = '<link rel="icon" href="/default.ico"><link rel="manifest" href="/manifest.webmanifest">';
        }
        Launcher ??= load("components/LauncherIcons.web.tsx", new Map(), {
            react: require("react"),
            "expo-asset": { Asset: { fromModule: name => ({ uri: "/" + name + ".png" }) } },
            "@/constants/useThemes": { useTheme: () => art },
            "@/constants/themeIcons": { themeIcon: value => value },
        }, { document }).default;
        return Launcher();
    });
    for (const value of ["special", "regular"]) {
        art = value;
        await view.render();
        assert.equal(document.querySelectorAll("link[rel=icon]").length, 1);
        assert.equal(document.querySelector("link[rel=icon]").getAttribute("href"), "/" + art + ".png");
        assert.equal(document.querySelector("link[rel=manifest]").getAttribute("href"), "/manifest.webmanifest");
    }
});

test("the simulator probe waits for foreground and verifies the icon UIKit returns", async t => {
    const { school } = require("./schoolFixture.cjs");
    const mount = require("./render.cjs");
    const f = school(undefined, "ios");
    f.include("utils/appleIcon.ts", "@/utils/appleIcon");
    await f.ready;
    const files = new Map();
    const native = f.adapters["react-native"];
    native.AppState.currentState = "inactive";
    native.Text = "span";
    let press;
    native.Pressable = ({ onPress, children }) => {
        press = onPress;
        return children;
    };
    let current = "IconDefault";
    const calls = [];
    const { default: Probe } = f.read("scripts/ci/picker-probe.ios.tsx", {
        "expo-device": { isDevice: false },
        "expo-file-system": {
            Paths: { document: "test" },
            File: class {
                constructor(directory, name) { this.name = name; }
                writeSync(value) { files.set(this.name, value); }
            },
        },
        "expo-alternate-app-icons": {
            supportsAlternateIcons: true,
            getAppIconName: () => current,
            async setAlternateAppIcon(name) {
                calls.push(name);
                return current = name;
            },
        },
    });
    const view = await mount(t, Probe, element => element);
    assert.equal(files.size, 0);
    await view.act(press);
    assert.deepEqual(calls, []);
    assert.equal(files.get("launcher-step.txt"), "awaiting foreground");
    assert.equal(files.has("launcher.txt"), false);
    native.AppState.currentState = "active";
    await view.act(f.foreground);
    await view.act(f.foreground);
    assert.deepEqual(calls, ["IconExams"]);
    assert.equal(files.get("launcher.txt"), "IconExams");
});

test("a missing Apple callback is bounded and cannot impersonate an applied icon", async () => {
    let finish;
    let timerCleared = 0;
    const { selectAppleIcon } = load("utils/appleIcon.ts", new Map(), {}, {
        setTimeout(done, delay) {
            assert.equal(delay, 10_000);
            finish = done;
            return 5;
        },
        clearTimeout(timer) {
            assert.equal(timer, 5);
            timerCleared++;
        },
    });
    let name = "IconDefault";
    const icons = {
        getAppIconName: () => name,
        setAlternateAppIcon: () => new Promise(() => {}),
    };
    await selectAppleIcon(icons, null);
    assert.equal(finish, undefined);
    const stalled = selectAppleIcon(icons, "IconExams");
    finish();
    await assert.rejects(stalled, /did not confirm/);
    const applied = selectAppleIcon(icons, "IconExams");
    name = "IconExams";
    finish();
    await applied;
    icons.setAlternateAppIcon = async () => null;
    await assert.rejects(selectAppleIcon(icons, null), /did not confirm/);
    icons.setAlternateAppIcon = async () => { throw new Error("system refused"); };
    await assert.rejects(selectAppleIcon(icons, null), /system refused/);
    assert.equal(timerCleared, 4);
});

test("saved appearance presets retain only personal, ordinary colors", () => {
    const { namedAppearance, readThemes } = load("constants/appearance.ts");
    const settings = { theme: "dark", accent: "#2266DD", tintBackground: true, activeClassId: "private" };
    const saved = namedAppearance("  Night ", settings);
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), {
        theme: "dark", name: "Night", accent: "#2266dd", tintBackground: true,
    });
    for (const theme of ["rainbow", "redgradient", "exams", "unknown"]) {
        assert.equal(namedAppearance("Choice", { ...settings, theme }), undefined);
        assert.equal(readThemes([{ ...saved, theme }]), null);
    }
    for (const name of ["", "  ", "a\tb", "name\u202e.", "a".repeat(37)]) {
        assert.equal(namedAppearance(name, settings), undefined);
    }
    assert.equal(namedAppearance("default", { ...settings, accent: "" }).accent, "");
    assert.equal(namedAppearance("value", { ...settings, accent: "invalid" }), undefined);
    assert.equal(namedAppearance("value", { ...settings, tintBackground: "no" }), undefined);
    assert.equal(readThemes(undefined).length, 0);
    assert.equal(readThemes([saved, { ...saved, name: " night " }]), null);
    assert.equal(readThemes([{ ...saved, name: "Caffè" }, { ...saved, name: "caffe\u0300" }]), null);
    for (const rows of [[null], [1], [{ name: null }], [saved, { ...saved, theme: "exams" }], "bad", Array(13)]) {
        assert.equal(readThemes(rows), null);
    }
    const [look] = readThemes([{ ...saved, activeClassId: "not-an-appearance", themeGrant: {} }]);
    assert.deepEqual(look, saved);
});

test("native tabs leave the page background to the stack and keep safe insets and tab colors", () => {
    const React = require("react");
    const tabs = Object.assign(() => null, { Trigger: Object.assign(() => null, { Label: () => null, Icon: () => null }) });
    const theme = { type: "light", background: "#fff", opaqueCard: "#eee", text: "#222", link: "#113377" };
    const render = (OS, width, fontScale = 1) => load("components/MainTabs.tsx", new Map(), {
        "react/jsx-runtime": require("react/jsx-runtime"),
        "expo-router/native-tabs": { NativeTabs: tabs },
        "react-native": { Platform: { OS }, useWindowDimensions: () => ({ width, fontScale }) },
        "react-native-safe-area-context": { SafeAreaView: "safe-area" },
        "@/constants/useThemes": { useTheme: () => theme },
        "@/constants/LanguageContext": { useLanguage() {} },
        "@/constants/i18n": { t: key => key },
    }).default();
    const screen = render("ios", 390);
    assert.deepEqual([...screen.props.edges], ["top"]);
    assert.equal(screen.props.style.flex, 1);
    assert.equal(screen.props.style.backgroundColor, undefined);
    const bar = React.Children.only(screen.props.children);
    assert.equal(bar.props.backgroundColor, theme.opaqueCard);
    assert.equal(bar.props.iconColor.selected, theme.link);
    assert.deepEqual(React.Children.toArray(bar.props.children).map(child => child.props.name),
        ["home", "calendar", "registry", "profile", "ai"]);

    const android = render("android", 411);
    assert.deepEqual([...android.props.edges], []);
    const settings = React.Children.only(android.props.children).props;
    assert.equal(settings.labelVisibilityMode, "labeled");
    assert.equal(settings.indicatorColor, "#1133771a");
    assert.equal(settings.backgroundColor, "#f7f8fb");
    assert.ok(contrast(theme.link, settings.backgroundColor) >= 4.5);
    for (const [width, scale] of [[320, 1], [411, 1.4]]) {
        assert.equal(render("android", width, scale).props.children.props.labelVisibilityMode, "selected");
    }
    const zoomed = render("android", 411, 1.75).props.children.props;
    assert.equal(zoomed.labelVisibilityMode, "unlabeled");
    for (const tab of React.Children.toArray(zoomed.children)) {
        assert.equal(tab.props.accessibilityLabel, "root.tabs." + tab.props.name + ".label");
    }
    theme.type = "dark";
    assert.equal(render("android", 800).props.children.props.backgroundColor, theme.opaqueCard);
});

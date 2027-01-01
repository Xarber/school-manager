// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const load = require("./load.cjs");
const mount = require("./render.cjs");
const en = require("../locales/en.json");

const dates = load("utils/schoolDates.ts");
const actions = [];
const device = { width: 411, fontScale: 1 };
const platform = { OS: "android" };

const { AgendaDay, AgendaRow } = load("components/Agenda.tsx", undefined, {
    react: React, "react/jsx-runtime": require("react/jsx-runtime"),
    "react-native": {
        StyleSheet: { create: obj => obj }, Platform: platform,
        View: ({ children }) => React.createElement("div", null, children),
        Text: ({ children }) => React.createElement("span", null, children),
        Pressable: ({ onPress, accessibilityLabel, disabled, children }) =>
            React.createElement("button", { onClick: onPress, disabled, "aria-label": accessibilityLabel }, children),
        useWindowDimensions: () => device,
    },
    "@expo/vector-icons": { Ionicons: props => React.createElement("i", { "aria-hidden": props["aria-hidden"] }, "\uf5e1") },
    "expo-router": { router: { push: action => actions.push(action) } },
    "@/components/Loading": {}, "@/data/useAgenda": {}, "@/data/UserDataContext": {},
    "@/data/PersonalContext": {}, "@/data/localClass": {}, "@/data/datamanager": {}, "@/data/linkedRecords": {},
    "@/utils/schoolDates": dates, "@/data/agenda": load("data/agenda.ts", undefined, { "@/utils/schoolDates": dates }),
    "@/constants/i18n": { locale: "en", t: key => key.split(".").reduce((o, name) => o[name], en) },
    "@/constants/useThemes": { useTheme: () => ({ text: "#111", link: "#034" }) },
    "./DateField": {}, "./SubjectChoices": {}, "./OptionList": {},
    "./SchoolControls": { Section: ({ children }) => children, Action: ({ label }) => React.createElement("button", null, label) },
    "./PersonalEditor": { openPlan: action => actions.push(action) },
});

test("Home opens the exact calendar day and private entry at both text sizes without reading icon glyphs", async t => {
    const day = new Date(2027, 0, 1, 11);
    const item = { id: "fixture", kind: "session", personal: {}, date: day, title: "Symmetry", description: "Examples" };
    const agenda = { group: { schedule: [] }, items: [item], subjects: [] };
    const view = await mount(t, () => null, () => React.createElement(AgendaDay, { day, agenda }));
    const buttons = () => Array.from(document.querySelectorAll("button"));
    let visit;
    for (const fontScale of [1, 1.75]) {
        device.fontScale = fontScale;
        await view.render();
        const [heading, entry] = buttons();
        assert.equal(heading.getAttribute("aria-label"), "Today, Friday, January 1, Open in Calendar");
        assert.equal(entry.getAttribute("aria-label"), "11:00, Symmetry, Private · Study session, Examples");
        assert.equal(document.querySelectorAll('i:not([aria-hidden="true"])').length, 0);
        await view.act(() => { heading.click(); entry.click(); });
        assert.equal(actions.at(-2).pathname, "/calendar");
        assert.equal(actions.at(-2).params.day, "2027-01-01");
        assert.notEqual(actions.at(-2).params.visit, visit);
        visit = actions.at(-2).params.visit;
        assert.equal(actions.at(-1).id, "fixture");
    }

    agenda.items = [];
    await view.render();
    assert.equal(buttons().length, 1);
    assert.ok(buttons()[0].getAttribute("aria-label").includes(en.agenda.clear));
    agenda.items = Array.from({ length: 7 }, (_, index) => ({ ...item, id: String(index) }));
    await view.render();
    assert.equal(buttons().length, 8);
    assert.equal(buttons().at(-1).textContent, en.agenda.viewDay);
});

test("web day controls use their own text and include the calendar action once", async t => {
    platform.OS = "web";
    t.after(() => { platform.OS = "android"; });
    const day = new Date(2027, 0, 1, 11);
    const item = { id: "fixture", kind: "homework", date: day, title: "Angles" };
    const agenda = { group: { schedule: [] }, items: [], subjects: [] };
    const view = await mount(t, () => null, () => React.createElement(AgendaDay, { day, agenda }));
    for (const [items, highlighted, empty] of [[[], [], true], [[item], [], false], [[item], [item], false]]) {
        Object.assign(agenda, { items, highlighted });
        await view.render();
        const header = document.querySelector("button");
        assert.equal(header.hasAttribute("aria-label"), false);
        assert.ok(header.textContent.includes("Friday, January 1"));
        assert.equal(header.textContent.includes(en.agenda.clear), empty);
        assert.equal(header.textContent.split(en.agenda.viewDay).length, 2);
    }
});

test("the dated row speaks its date once and the screenshot preview cannot open a real editor", async t => {
    const item = { id: "fixture", kind: "homework", title: "Angles", date: new Date(2027, 0, 1, 9), completed: true };
    const before = actions.length;
    const view = await mount(t, () => null, () => React.createElement(AgendaRow, { item, withDay: true, preview: true }));
    const row = document.querySelector("button");
    assert.equal(row.getAttribute("aria-label"), "Friday, January 1, 09:00, Angles, Homework · " + en.planner.completed);
    assert.equal(row.disabled, true);
    await view.act(() => row.click());
    assert.equal(actions.length, before);
});

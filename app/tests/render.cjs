const { JSDOM } = require("jsdom");
const React = require("react");
const { createRoot } = require("react-dom/client");

// Mount a real React tree with local storage and networking provided by the
// test. React's act waits for effects scheduled by state changes and promises.
async function mount(t, read, children = () => null, wrap = child => child) {
    const dom = new JSDOM("<main></main>", { url: "https://school.example/" });
    global.window = dom.window;
    global.document = dom.window.document;
    global.IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot(document.querySelector("main"));
    const state = {};

    function Probe() {
        state.current = read();
        return children(state.current);
    }

    state.act = async operation => {
        let result;
        await React.act(async () => {
            result = await operation();
            await new Promise(resolve => setImmediate(resolve));
        });
        return result;
    };
    state.render = () => state.act(() => root.render(wrap(React.createElement(Probe))));
    t.after(async () => {
        await React.act(() => root.unmount());
        dom.window.close();
        delete global.window;
        delete global.document;
        delete global.IS_REACT_ACT_ENVIRONMENT;
    });
    await state.render();
    return state;
}

module.exports = mount;

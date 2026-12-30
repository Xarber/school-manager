// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const chat = load("data/chat.ts");
const media = load("data/chatMedia.ts", new Map(), { "./chat": chat }, { FormData });
const room = { kind: "school", target: "school", title: "Not shared" };
const event = { title: "Workshop", date: new Date().toISOString(), location: "Library" };

test("class tabs isolate draft text, reply links, attachments and late send receipts", () => {
    const feed = { ...room, kind: "classFeed" };
    const chatKey = chat.threadKey({ ...feed, kind: "class" });
    const feedKey = chat.threadKey(feed);
    const chatDraft = chat.updateThread(new Map(), chatKey, { draft: "Chat", draftId: "a" });
    const first = chat.updateThread(chatDraft, feedKey, { draft: "Post", draftId: "b", replyTo: "parent" });
    const edited = chat.updateThread(first, feedKey, { replyTo: undefined, draftId: undefined });
    assert.equal(chat.updateThread(edited, feedKey, { draft: "" }, "b"), edited);
    assert.equal(edited.get(chatKey).draft, "Chat");
    assert.equal(edited.get(feedKey).draft, "Post");
    assert.equal(edited.get(feedKey).replyTo, undefined);
    const file = { name: "test.txt", file: new Blob(["hello"]) };
    const body = media.publicationBody(feed, "b", "Post", "message", [file], undefined, "parent");
    assert.equal(JSON.parse(body.get("post")).replyTo, "parent");
    assert.equal(media.publicationBody(room, "b", "Post", "message", [], undefined, "parent").replyTo, undefined);
    const post = { id: "b", text: "Post", revision: 1, createdAt: 1 };
    const changes = chat.mergeMessages([post], [{ ...post, replyTo: "parent" }]);
    assert.equal(changes[0].replyTo, "parent");
    assert.equal(chat.updateThread(edited, feedKey, null).has(chatKey), true);
});

test("a calendar snapshot replaces removed events and leaves messages and moderation intact", () => {
    const message = { id: "same", revision: 1, createdAt: 1, text: "Hello" };
    const entry = { ...message, createdAt: 2, event };
    const next = media.updateTimeline([], [message], [entry]);
    assert.deepEqual(Array.from(next, chat.messageKey), ["event:same", "same"]);
    const revised = media.updateTimeline(next, [{ ...message, removed: true, revision: 2 }]);
    assert.equal(revised[0], entry);
    assert.ok(revised[1].removed);
    const deleted = media.updateTimeline(revised, [message], []);
    assert.equal(deleted.length, 1);
    assert.ok(deleted[0].removed);
    assert.equal(chat.activityFor(entry).preview.text, "Workshop");
    assert.equal(chat.activityFor({ ...message, text: "", media: [{ mimetype: "image/png" }] }).preview.mediaKind, "image");
});

test("album validation is cumulative and rejects empty, invalid and oversized selections", () => {
    const check = sizes => media.selectionError(sizes.map(size => ({ size })), { maxFiles: 2, maxBytes: 120 });
    assert.equal(check([90, 30]), undefined);
    assert.equal(check([90, 31]), "size");
    assert.equal(check([20, 20, 20]), "count");
    for (const size of [-1, 0, .1, NaN, Infinity]) assert.equal(check([size]), "invalid");
    assert.equal(media.fileSize(35), "1 KB");
    assert.equal(media.fileSize(1572864), "1.5 MB");
    assert.equal(media.elapsed(61.9), "1:01");
    assert.equal(media.elapsed(media.maxVoiceSeconds), "2:00");
    assert.equal(media.elapsed(Infinity), "0:00");
    assert.equal(media.elapsed(-1), "0:00");
});

test("one idempotency key binds an ordered album, its descriptions and the school event", async () => {
    const items = ["first", "second"].map((name, i) => ({
        name: name + ".txt", alt: i === 0 ? "schedule" : "", file: new Blob([name]), uri: "blob:private" + i,
    }));
    const form = media.publicationBody(room, "token", "", "event", items, event);
    assert.deepEqual(JSON.parse(form.get("post")), {
        kind: room.kind, target: room.target, id: "token", type: "event", text: "", event, descriptions: ["schedule", ""],
    });
    const files = form.getAll("file");
    assert.deepEqual(files.map(item => item.name), ["first.txt", "second.txt"]);
    assert.equal(await files[1].text(), "second");
    const notice = media.publicationBody(room, "notice", "Closing early", "announcement", []);
    assert.equal(notice.type, "announcement");
    assert.equal(notice.title, undefined);
    class NativeForm {
        parts = [];
        append(key, data) { this.parts.push([key, data]); }
    }
    const mobile = load("data/chatMedia.ts", new Map(), { "./chat": chat }, { FormData: NativeForm });
    const body = mobile.publicationBody(room, "voice", "", "message",
        [{ uri: "file:///cache/audio", name: "voice.m4a", mimetype: "audio/mp4" }]);
    assert.equal(body.parts[1][1].type, "audio/mp4");
    assert.equal(body.parts[1][1].uri, "file:///cache/audio");
});

test("picker removes only its private working copy and releases both image handles", async () => {
    const removed = [];
    let releases = 0;
    let dimensions;
    let fail = false;
    class File {
        constructor(uri, name) { this.uri = name ? uri.uri + name : uri; }
        exists = true;
        size = 955;
        delete() { removed.push(this.uri); }
        write(bytes) { if (!bytes.length) throw new Error("empty"); }
    }
    const context = {
        resize(value) { dimensions = value; },
        release() { releases++; },
        async renderAsync() {
            return {
                release: context.release,
                async saveAsync() {
                    if (fail) throw new Error("save failed");
                    return { uri: "file:///cache/photo.jpg" };
                },
            };
        },
    };
    const photo = { type: "image", width: 4000, height: 2100, uri: "file:///cache/source.heic" };
    const movie = { type: "video", mimeType: "video/quicktime", uri: "file:///Library/Original.mov" };
    const picker = { UIImagePickerPreferredAssetRepresentationMode: { Compatible: 1 },
        launchImageLibraryAsync: async options => {
            assert.equal(options.orderedSelection, true);
            assert.equal(options.selectionLimit, 2);
            return { assets: [photo, movie] };
        } };
    const docs = { getDocumentAsync: async () => ({ assets: [{ uri: "file:///Documents/memo.txt", name: "memo.txt" }] }) };
    const api = load("utils/localMedia.ts", new Map(), {
        "expo-image-picker": picker, "expo-file-system": { File, Paths: { cache: { uri: "file:///cache/" } } },
        "expo-document-picker": docs, "expo-image-manipulator": { ImageManipulator: { manipulate: () => context }, SaveFormat: {} },
    });
    const [image, video] = await api.pickMedia("library", 2);
    assert.equal(image.name, "Photo.jpg");
    assert.equal(dimensions.width, 2048);
    assert.equal(releases, 2);
    const [doc] = await api.pickMedia("files", 1);
    for (const file of [image, video, doc]) file.dispose();
    assert.deepEqual(removed, ["file:///cache/source.heic", "file:///cache/photo.jpg"]);
    const preview = await api.temporaryMedia(new Uint8Array([5]).buffer, "school.txt", "text/plain");
    preview.dispose();
    assert.match(removed.at(-1), /^file:\/\/\/cache\/sm-media-.*\.txt$/);
    await assert.rejects(api.temporaryMedia(new ArrayBuffer(0), "school.txt", "text/plain"));
    fail = true;
    const pending = { ...movie, uri: "file:///cache/unprocessed.mov" };
    picker.launchImageLibraryAsync = async () => ({ assets: [photo, pending, movie] });
    await assert.rejects(api.pickMedia("library", 3), /save failed/);
    assert.deepEqual(removed.slice(-2), [photo.uri, pending.uri]);
    assert.equal(releases, 4);
    await assert.rejects(api.pickMedia("library", 2), { name: "RangeError" });
    assert.equal(releases, 4);
    assert.deepEqual(removed.slice(-2), [photo.uri, pending.uri]);
    docs.getDocumentAsync = async () => ({ assets: [pending, { uri: "file:///Documents/memo.txt" }] });
    await assert.rejects(api.pickMedia("files", 1), { name: "RangeError" });
    assert.equal(removed.at(-1), pending.uri);
    await assert.rejects(api.pickMedia("library", 0), { name: "RangeError" });
    api.localFile("file:///cache/%2e%2e/Documents/source.pdf", "source.pdf", "application/pdf").dispose();
    assert.ok(removed.every(uri => uri.startsWith("file:///cache/") && !uri.includes("Documents")));
    picker.launchImageLibraryAsync = docs.getDocumentAsync = async () => ({ canceled: true });
    assert.equal((await api.pickMedia("library", 2)).length, 0);
    assert.equal((await api.pickMedia("files", 1)).length, 0);
});

test("web voice capture releases microphone tracks on success, permission races and encoder failure", async () => {
    let count = 0;
    let blocked = false;
    let failure = false;
    const stream = { getTracks: () => [{ stop: () => count++ }] };
    class Recorder {
        static isTypeSupported(type) { return type.startsWith("audio/webm"); }
        start() { if (failure) throw new Error("No recorder"); }
        stop() {
            this.ondataavailable({ data: new Blob(["sound"]) });
            this.onstop();
        }
    }
    const browser = load("utils/localMedia.web.ts", new Map(), { "expo-document-picker": {} }, { Blob });
    const { useVoiceCapture } = load("utils/useVoiceCapture.web.ts", new Map(), { "./localMedia.web": browser }, {
        Blob, MediaRecorder: Recorder, navigator: { mediaDevices: {
            getUserMedia: async () => { if (blocked) throw new Error("Denied"); return stream; },
        } },
    });
    const start = useVoiceCapture();
    const finish = await start(new AbortController().signal);
    const recording = await finish();
    assert.equal(recording.mimetype, "audio/webm");
    assert.equal(recording.size, 5);
    recording.dispose();
    assert.equal(count, 1);
    await assert.rejects(start(AbortSignal.abort()));
    assert.equal(count, 2);
    failure = true;
    await assert.rejects(start(new AbortController().signal));
    assert.equal(count, 3);
    blocked = true;
    await assert.rejects(start(new AbortController().signal));
    assert.equal(count, 3);
});

test("native voice capture restores the playback route after interruption and successful review", async () => {
    let permitted = true;
    let failed = false;
    const recording = [];
    const { useVoiceCapture } = load("utils/useVoiceCapture.ts", new Map(), {
        react: { useCallback: fn => fn },
        "./localMedia": { localFile: (uri, name, mimetype) => ({ uri, name, mimetype }) },
        "expo-audio": {
            RecordingPresets: {}, requestRecordingPermissionsAsync: async () => ({ granted: permitted }),
            setAudioModeAsync: async mode => recording.push(mode.allowsRecording),
            useAudioRecorder: () => ({
                uri: "file:///cache/voice.m4a", record: () => {}, stop: async () => {},
                prepareToRecordAsync: async () => { if (failed) throw new Error("Interrupted"); },
            }),
        },
    });
    const start = useVoiceCapture();
    const finish = await start(new AbortController().signal);
    assert.equal((await finish()).mimetype, "audio/mp4");
    failed = true;
    await assert.rejects(start(new AbortController().signal));
    permitted = false;
    await assert.rejects(start(new AbortController().signal));
    assert.deepEqual(recording, [true, false, true, false]);
});

test("a cancelled microphone start cannot stop a retry or delete an earlier draft", async () => {
    const preparing = Promise.withResolvers();
    const started = Promise.withResolvers();
    const calls = [];
    const discarded = [];
    let attempts = 0;
    const recorder = {
        uri: "previous",
        async prepareToRecordAsync() {
            attempts++;
            if (attempts === 3) throw new Error("No storage");
            this.uri = "clip-" + attempts;
            if (attempts === 1) {
                started.resolve();
                await preparing.promise;
            }
        },
        record() { calls.push("start " + this.uri); },
        async stop() {
            calls.push("stop " + this.uri);
            if (attempts === 4) throw new Error("Disconnected");
        },
    };
    const { useVoiceCapture } = load("utils/useVoiceCapture.ts", new Map(), {
        react: { useCallback: fn => fn },
        "./localMedia": { localFile: uri => ({ uri, dispose: () => discarded.push(uri) }) },
        "expo-audio": {
            RecordingPresets: {}, requestRecordingPermissionsAsync: async () => ({ granted: true }),
            setAudioModeAsync: async mode => calls.push(mode.allowsRecording ? "record" : "listen"),
            useAudioRecorder: () => recorder,
        },
    });
    const capture = useVoiceCapture();
    const first = new AbortController();
    const cancelled = capture(first.signal);
    await started.promise;
    await assert.rejects(capture(new AbortController().signal), /in use/);
    first.abort();
    const waiting = new AbortController();
    const delayed = capture(waiting.signal);
    await new Promise(resolve => setImmediate(resolve));
    waiting.abort();
    const retry = capture(new AbortController().signal);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(attempts, 1);
    preparing.resolve();
    await assert.rejects(cancelled, /cancel/i);
    await assert.rejects(delayed, /cancel/i);
    const finish = await retry;
    assert.equal((await finish()).uri, "clip-2");
    await assert.rejects(finish(), /ended/);
    assert.deepEqual(calls, ["record", "stop clip-1", "listen", "record", "start clip-2", "stop clip-2", "listen"]);
    assert.deepEqual(discarded, ["clip-1"]);
    await assert.rejects(capture(new AbortController().signal), /storage/);
    assert.deepEqual(discarded, ["clip-1"]);
    const interrupted = await capture(new AbortController().signal);
    await assert.rejects(interrupted(), /Disconnected/);
    assert.deepEqual(discarded, ["clip-1", "clip-4"]);
    assert.equal(calls.at(-1), "listen");
});

test("web selection re-encodes photos, preserves documents and releases every temporary URL", async () => {
    const revoked = [];
    let made = 0;
    const uri = { createObjectURL: () => "blob:" + (++made), revokeObjectURL: name => revoked.push(name) };
    const canvas = {
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (callback, type) => callback(new Blob(["pixels"], { type })),
    };
    class Image {
        naturalWidth = 4096;
        naturalHeight = 2048;
        async decode() {}
    }
    const selection = { assets: [{ uri: "blob:photo", name: "original.png", file: new Blob(["GPS"], { type: "image/png" }) }] };
    const browser = load("utils/localMedia.web.ts", new Map(), {
        "expo-document-picker": { getDocumentAsync: async () => selection },
    }, { Blob, URL: uri, Image, document: { createElement: () => canvas } });
    const [image] = await browser.pickMedia("library", 2);
    assert.deepEqual([canvas.width, canvas.height], [2048, 1024]);
    assert.equal(image.mimetype, "image/jpeg");
    assert.equal(await image.file.text(), "pixels");
    assert.deepEqual(revoked, ["blob:photo"]);
    image.dispose();
    const [original] = await browser.pickMedia("files", 1);
    assert.equal(await original.file.text(), "GPS");
    original.dispose();
    const preview = await browser.temporaryMedia(new Uint8Array([5]).buffer, "small.txt", "text/plain");
    preview.dispose();
    assert.ok(revoked.includes("blob:3"));
    selection.assets.push({ uri: "blob:bad", file: new Blob(["x"], { type: "text/html" }) });
    await assert.rejects(browser.pickMedia("library", 1), { name: "RangeError" });
    await assert.rejects(browser.pickMedia("library", 2), /Unsupported/);
    assert.ok(revoked.includes("blob:4"));
    selection.assets[1] = { uri: "blob:missing" };
    await assert.rejects(browser.pickMedia("files", 2), /Missing/);
    selection.canceled = true;
    assert.equal((await browser.pickMedia("library", 3)).length, 0);
});

test("voice drafts discard on blur, tolerate delayed permission and stop at two minutes without sending", async () => {
    const saved = [];
    let discarded = 0;
    let failures = 0;
    let stopCount = 0;
    let state, blur, tick, pending;
    let now = 0;
    const closed = () => { tick = undefined; };
    const finish = async () => {
        stopCount++;
        return { dispose() { discarded++; } };
    };
    let capture = async () => finish;
    const { useVoiceDraft } = load("utils/useVoiceDraft.ts", new Map(), {
        react: {
            useCallback: fn => fn, useRef: current => ({ current }), useEffect: fn => fn(),
            useState: initial => [initial, next => { if (typeof next === "boolean") pending = next; }],
        },
        "react-native": { AppState: { addEventListener(_, fn) { state = fn; return { remove() {} }; } } },
        "expo-router": { useFocusEffect(fn) { blur = fn(); } },
        "@/data/chatMedia": media,
        "./useVoiceCapture": { useVoiceCapture: () => signal => capture(signal) },
    }, { Date: { now: () => now }, AbortController, setInterval(fn) { tick = fn; return 1; }, clearInterval: closed });
    const voice = useVoiceDraft(item => saved.push(item), () => failures++);
    await voice.start();
    await voice.start();
    tick();
    state("inactive");
    assert.equal(stopCount, 0);
    state("background");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(discarded, 1);
    assert.equal(saved.length, 0);
    assert.equal(tick, undefined);
    await voice.start();
    now = 120000;
    tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(saved.length, 1);
    assert.equal(pending, false);
    await voice.start();
    await voice.stop(true);
    assert.equal(saved.length, 2);
    capture = async () => { throw new Error("Permission denied"); };
    await voice.start();
    assert.equal(failures, 1);
    capture = async () => async () => { throw new Error("Interrupted"); };
    await voice.start();
    await voice.stop(true);
    assert.equal(failures, 2);
    const permission = Promise.withResolvers();
    capture = () => permission.promise;
    const started = voice.start();
    blur();
    permission.resolve(finish);
    await started;
    await voice.stop(false);
    assert.equal(discarded, 2);
    assert.equal(saved.length, 2);
    assert.equal(failures, 2);
});

test("room changes preserve local media until sending, losing access or closing the inbox", () => {
    let count = 0;
    const photo = { dispose() { count++; } };
    const sender = { attachments: { files: [photo] } };
    const drafts = new Map([["a", sender], ["b", { draft: "" }]]);
    let kept = media.retainDrafts(new Set(), drafts.values());
    drafts.set("a", { attachments: { files: [{ ...photo, alt: "Garden" }] } });
    kept = media.retainDrafts(kept, drafts.values());
    assert.equal(count, 0);
    drafts.delete("a");
    kept = media.retainDrafts(kept, drafts.values());
    assert.equal(count, 1);
    kept = media.retainDrafts(kept, [sender]);
    media.retainDrafts(kept, []);
    assert.equal(count, 2);
});

function previewModule(files = {}, storage = {}) {
    return load("components/useAttachmentPreview.ts", new Map(), {
        react: require("react"), "@/utils/files": files, "@/utils/localMedia": storage,
    }, { AbortController });
}

test("a photo is verified, released on page change and never replaced by a late download", async t => {
    const React = require("react");
    const released = [];
    const reads = [];
    const deferred = Promise.withResolvers();
    const { MediaContext, useAttachmentPreview } = previewModule({
        digestBytes: async bytes => String(bytes[0]),
    }, {
        temporaryMedia: async bytes => ({ uri: "file:" + bytes[0], dispose: () => released.push(bytes[0]) }),
    });
    const access = { active: true, load: async (id, event, index, signal) => {
        assert.equal(id, "album");
        assert.equal(event, true);
        reads.push({ index, signal });
        return index === 1 ? deferred.promise : new Uint8Array([index]);
    } };
    const file = { name: "photo.jpg", mimetype: "image/jpeg", size: 1 };
    let index = 0;
    const view = await require("./render.cjs")(t, () => useAttachmentPreview({
        id: "album", event: true, index, file: { ...file, sha256: String(index) },
    }), undefined, child => React.createElement(MediaContext.Provider, { value: access }, child));
    assert.equal(view.current.uri, "file:0");
    await view.render();
    assert.equal(reads.length, 1);
    index = 1;
    await view.render();
    assert.deepEqual(released, [0]);
    assert.equal(view.current.uri, undefined);
    index = 3;
    await view.render();
    assert.ok(reads[1].signal.aborted);
    await view.act(() => deferred.resolve(new Uint8Array([1])));
    assert.equal(view.current.uri, "file:3");
    assert.deepEqual(reads.map(row => row.index), [0, 1, 3]);
    assert.deepEqual(released, [0]);
});

test("audio waits for consent and bad lengths and digests never reach the player", async t => {
    const React = require("react");
    const stored = [];
    const queue = [new Uint8Array(0), new Uint8Array([4]), new Uint8Array([7])];
    const { MediaContext, useAttachmentPreview } = previewModule({
        digestBytes: async bytes => String(bytes[0]),
    }, {
        temporaryMedia: async bytes => {
            stored.push(bytes[0]);
            return { uri: "voice", dispose() {} };
        },
    });
    const file = { name: "note.m4a", mimetype: "audio/mp4", size: 1, sha256: "7" };
    const access = { active: true, load: async () => queue.shift() };
    const view = await require("./render.cjs")(t, () => useAttachmentPreview({
        id: "audio", event: false, index: 0, file,
    }), undefined, child => React.createElement(MediaContext.Provider, { value: access }, child));
    assert.equal(queue.length, 3);
    for (let attempt = 0; attempt < 2; attempt++) {
        await view.act(view.current.begin);
        assert.ok(view.current.failed);
        assert.deepEqual(stored, []);
    }
    await view.act(view.current.begin);
    assert.equal(view.current.failed, false);
    assert.equal(view.current.uri, "voice");
    assert.deepEqual(stored, [7]);
});

function attachmentModule() {
    const React = require("react");
    const box = ({ children }) => React.createElement("div", null, children);
    const preview = previewModule();
    const attachments = load("components/ChatAttachments.tsx", new Map(), {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": { StyleSheet: { create: s => s }, View: box, Text: box },
        "react-native-reanimated": { useReducedMotion: () => true },
        "react-native-safe-area-context": {}, "expo-image": {}, "@expo/vector-icons": { Ionicons: () => null },
        "@/constants/i18n": { t: key => key },
        "@/data/chat": chat, "@/data/chatMedia": media, "@/utils/files": {},
        "./useAttachmentPreview": preview, "./AttachmentPages": {}, "./PhotoViewer": {}, "./AlbumControl": {},
        "./VoicePlayer": {}, "./InlineVideo": {}, "./Loading": {},
        "./ChatIdentity": {
            useChatColors: () => ({ theme: {} }),
            ChatControl: ({ disabled }) => React.createElement("button", { disabled }),
        },
    });
    return { ...attachments, MediaContext: preview.MediaContext };
}

test("album controls keep unavailable arrows inert and leave the other actions available", () => {
    const api = { "react/jsx-runtime": require("react/jsx-runtime"), "@expo/vector-icons": { Ionicons: "span" } };
    const web = load("components/AlbumControl.web.tsx", new Map(), {
        ...api, "@/constants/useThemes": { useTheme: () => ({ link: "#115daf" }) }, "./albumControl.css": {},
    }).default;
    const native = load("components/AlbumControl.tsx", new Map(), {
        ...api, "react-native": { StyleSheet: { create: value => value }, Pressable: "Pressable" },
        "./ChatIdentity": { ChatControl: "ChatControl" },
    }).default;
    for (const inline of [false, true]) {
        let moves = 0, stops = 0;
        const event = { stopPropagation: () => stops++ };
        const arrow = { inline, icon: "chevron-forward", label: "Next", onPress: () => moves++ };
        const edge = web({ ...arrow, disabled: true }).props;
        assert.equal(edge.tabIndex, -1);
        assert.equal(edge["aria-disabled"], true);
        assert.equal(edge.disabled, undefined);
        edge.onClick(event);
        assert.equal(moves, 0);
        const active = web(arrow).props;
        assert.equal(active.tabIndex, 0);
        assert.equal(active["aria-label"], arrow.label);
        active.onClick(event);
        assert.equal(moves, 1);
        assert.equal(stops, 2);

        const button = native({ ...arrow, disabled: true });
        assert.equal(button.type, inline ? "ChatControl" : "Pressable");
        assert.equal(button.props.disabled, true);
        assert.equal(button.props.onPress, arrow.onPress);
    }
});

test("resizing an album cannot turn the browser's temporary scroll offset into a swipe", async t => {
    const React = require("react");
    let resize, scroll;
    const pages = load("components/AttachmentPages.tsx", new Map(), {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": {
            StyleSheet: { create: value => value }, Platform: { OS: "web" },
            View({ onLayout, children }) {
                if (onLayout) resize = width => onLayout({ nativeEvent: { layout: { width } } });
                return children;
            },
            ScrollView({ onScroll, children }) {
                scroll = (width, content, x) => onScroll({ nativeEvent: {
                    layoutMeasurement: { width }, contentSize: { width: content }, contentOffset: { x },
                } });
                return children;
            },
        },
        "@/constants/i18n": { t: key => key },
    }).default;
    const view = await require("./render.cjs")(t, () => React.useState(1), ([active, change]) =>
        React.createElement(pages, { active, change, count: 2, full: true }, () => null));
    await view.act(() => resize(320));

    // Both old pages now fit in the viewport. The browser clamps the
    // offset to zero before the outer view has measured its new width.
    await view.act(() => scroll(1440, 1440, 0));
    assert.equal(view.current[0], 1);
    await view.act(() => resize(1440));
    await view.act(() => scroll(1440, 1440, 0));
    assert.equal(view.current[0], 1);
    await view.act(() => scroll(1440, 2880, 0));
    assert.equal(view.current[0], 0);

    // Shrinking can also snap to an old boundary. Keep fractional
    // layout widths usable with the browser's rounded measurements.
    await view.act(() => scroll(320, 2880, 1440));
    assert.equal(view.current[0], 0);
    await view.act(() => resize(319.75));
    await view.act(() => scroll(320, 640, 320));
    assert.equal(view.current[0], 1);
});

test("the album counter names photos separately from attachments in both languages", () => {
    const { I18n } = require("i18n-js");
    const i18n = new I18n({ en: require("../locales/en.json"), it: require("../locales/it.json") });
    for (const OS of ["web", "ios", "android"]) {
        const { AttachmentPosition } = load("components/AttachmentPages.tsx", new Map(), {
            react: require("react"), "react/jsx-runtime": require("react/jsx-runtime"),
            "react-native": { Platform: { OS }, Text: "span", StyleSheet: { create: value => value } },
            "@/constants/i18n": i18n,
        });
        for (const [locale, file, photo] of [
            ["en", "Attachment 2 of 3", "Photo 1 of 2"],
            ["it", "Allegato 2 di 3", "Foto 1 di 2"],
        ]) {
            i18n.locale = locale;
            const inline = AttachmentPosition({ active: 1, count: 3, color: "black" });
            const viewer = AttachmentPosition({ active: 0, count: 2, full: true, color: "white" });
            assert.equal(inline.props.accessibilityLabel, file);
            assert.equal(viewer.props.accessibilityLabel, photo);
            for (const { props } of [inline, viewer]) {
                assert.equal(props.role, OS === "web" ? "status" : undefined);
                assert.equal(props.accessibilityLiveRegion, "polite");
            }
        }
    }
});

test("the isolated chat preview shows a file without a navigation tree or a live transfer", () => {
    const React = require("react");
    const { renderToStaticMarkup } = require("react-dom/server");
    const { default: Attachments, MediaContext } = attachmentModule();
    const item = { id: "sample:note", media: [{ name: "Study.pdf", size: 2048, mimetype: "application/pdf" }] };
    const render = (room, visible = true) => renderToStaticMarkup(React.createElement(MediaContext.Provider,
        { value: room }, React.createElement(Attachments, { item, visible })));
    const live = { active: true, load: () => assert.fail("Documents require an explicit download") };
    assert.match(render(), /Study\.pdf/);
    assert.match(render(), /disabled/);
    assert.doesNotMatch(render(live), /disabled/);
    assert.doesNotMatch(render({ ...live, active: false }), /Study\.pdf/);
    assert.doesNotMatch(render(live, false), /Study\.pdf/);
});

test("scrolling between text posts does not change the attachment window", async t => {
    const { useVisibleMedia } = attachmentModule();
    const view = await require("./render.cjs")(t, useVisibleMedia);
    const scroll = (...items) => view.act(() => view.current.changed({ viewableItems: items.map(item => ({ item })) }));
    const initial = view.current.visible;
    await scroll({ id: "text" }, { id: "removed", removed: true, media: [{}] });
    assert.equal(view.current.visible, initial);
    const photo = { id: "one", media: [{}] };
    const album = { ...photo, event };
    await scroll(photo, album);
    const both = view.current.visible;
    assert.deepEqual([...both], ["one", "event:one"]);
    await scroll({ id: "older" }, album, photo);
    assert.equal(view.current.visible, both);
    await scroll(album, { ...photo, removed: true });
    assert.deepEqual([...view.current.visible], ["event:one"]);
    await scroll({ ...photo, id: "other" });
    assert.deepEqual([...view.current.visible], ["other"]);
    await scroll();
    assert.equal(view.current.visible.size, 0);
});

test("repeated snapshots keep media alive and apply permission changes at the same revision", () => {
    const file = { name: "picture.png", mimetype: "image/png", size: 12, alt: "Hall", sha256: "a".repeat(64) };
    const original = {
        id: "update", revision: 1, createdAt: 12, text: "Concert", username: "school",
        canRemove: true, mine: false, media: [file],
    };
    const calendar = { ...original, event };
    const first = media.updateTimeline([], [original], [calendar]);
    const poll = media.updateTimeline(first, [structuredClone(original)], [structuredClone(calendar)]);
    assert.equal(poll, first);
    assert.equal(media.updateTimeline(first, [], []).length, 1);
    assert.equal(media.updateTimeline(first, [], undefined), first);

    for (const change of [
        { mine: true }, { canRemove: false }, { removed: true }, { announcement: true },
        { text: "Cancelled" }, { username: "staff" }, { createdAt: 13 }, { revision: 2 },
        { media: [] }, { media: undefined }, { media: [file, file] },
        ...[{ name: "stage.png" }, { alt: "Stage" }, { size: 14 }, { sha256: "b".repeat(64) },
            { mimetype: "video/mp4" }].map(fields => ({ media: [{ ...file, ...fields }] })),
    ]) {
        const updated = { ...original, ...change };
        const merged = chat.mergeMessages(first, [updated]);
        assert.notEqual(merged, first);
        assert.equal(merged.find(item => !item.event), updated);
        assert.equal(merged.find(item => item.event), calendar);
        assert.equal(first.find(item => !item.event), original);
    }
    for (const change of [{ date: "2027-01-03" }, { title: "Meet up" }, { location: "Garden" }]) {
        const renamed = { ...calendar, event: { ...calendar.event, ...change } };
        const merged = media.updateTimeline(first, [], [renamed]);
        assert.equal(merged.find(item => item.event), renamed);
        assert.equal(merged.find(item => !item.event), original);
    }
});

test("a quiet poll touches only the page in a long room, including stale replies", () => {
    let reads = 0;
    const history = chat.mergeMessages([], Array.from({ length: 20_000 }, (_, i) => ({
        get id() { reads++; return String(i); },
        revision: 1, createdAt: i, text: "Earlier",
    })));
    const copy = structuredClone(history.slice(500, 560));
    reads = 0;
    assert.equal(chat.mergeMessages(history, copy), history);
    assert.ok(reads <= copy.length, "do not re-index the room on each poll");
    const removed = { ...copy[0], text: undefined, removed: true, revision: 2 };
    const moderated = chat.mergeMessages(history, [removed, copy[0]]);
    assert.equal(moderated[500], removed);
    assert.equal(chat.mergeMessages(moderated, copy), moderated);
    assert.equal(history[500].text, "Earlier");
    assert.equal(chat.mergeMessages(history, copy), history);
    assert.equal(chat.mergeMessages(moderated, [{ ...removed, removed: false }]), moderated);
});

test("the inbox looks up each matching room once and preserves the order of tied rows", () => {
    let reads = 0;
    const activity = {
        get(key) {
            reads++;
            const i = Number(key.split(":")[1]);
            return i % 2 ? { lastMessage: i % 9 + 1 } : undefined;
        },
    };
    const rooms = Array.from({ length: 4_000 }, (_, i) => ({ kind: "direct", target: String(i), title: "@name." + i }));
    const rows = chat.inboxRows(rooms, activity, " @NaMe.");
    assert.equal(reads, rooms.length);
    assert.equal(rows.length, rooms.length);
    assert.deepEqual([...rows.slice(-2)], [rooms[3996], rooms[3998]]);
    assert.deepEqual([...rows.slice(0, 3)], [rooms[17], rooms[35], rooms[53]]);
    const empty = new Map();
    assert.equal(chat.clearPreviews(empty), empty);
    assert.equal(chat.updateThread(empty, "unknown", null), empty);
});

test("withdrawing an event clears only its preview, preserving drafts and later messages", () => {
    const key = "school:one";
    const post = { id: "shared", revision: 1, createdAt: 8, text: "Planning" };
    const entry = { ...post, event, createdAt: 19 };
    const draft = { draft: "Follow up", draftId: "draft", attachments: { files: [{ name: "photo" }] } };
    const previous = new Map([[key, { ...draft, ...chat.activityFor(entry) }]]);
    assert.equal(chat.updateThread(previous, key, { calendar: [entry] }), previous);
    assert.equal(chat.updateThread(previous, key, { withdrawnEvent: "other" }), previous);

    for (const change of [{ calendar: [] }, { withdrawnEvent: entry.id }]) {
        const cleared = chat.updateThread(previous, key, change);
        assert.equal(cleared.get(key).preview, undefined);
        assert.equal(cleared.get(key).lastMessage, undefined);
        assert.equal(cleared.get(key).attachments, draft.attachments);
        assert.equal(cleared.get(key).draft, draft.draft);
        const next = chat.updateThread(cleared, key, chat.activityFor(post));
        assert.equal(next.get(key).preview.text, "Planning");
        assert.equal(chat.updateThread(next, key, change), next);
    }

    const hidden = chat.clearPreviews(previous);
    assert.equal(chat.updateThread(hidden, key, { calendar: [] }).get(key).lastMessage, undefined);
    const later = chat.updateThread(previous, key, chat.activityFor({ ...post, createdAt: 22 }));
    assert.equal(chat.updateThread(later, key, { calendar: [] }), later);
    const receipt = chat.updateThread(previous, key, { draft: "", ...chat.activityFor(post) }, "draft");
    assert.equal(chat.updateThread(receipt, key, { calendar: [] }).get(key).preview, undefined);
    const replacement = chat.updateThread(previous, key, chat.activityFor({ ...post, createdAt: entry.createdAt }));
    assert.equal(replacement.get(key).preview.text, "Planning");
});

test("the native sample receipt requires valid JPEG bytes and released copies", async () => {
    const existing = new Map();
    const steps = [];
    const captured = new Uint8Array([9, 8, 7]).buffer;
    let encoded = new Uint8Array([255, 216, 11, 255, 217]).buffer;
    let keep = false;
    class File {
        constructor(uri, name) { this.uri = name || uri; }
        writeSync(step) { assert.equal(this.uri, "media-step.txt"); steps.push(step); }
        get exists() { return existing.has(this.uri); }
        arrayBuffer() { return existing.get(this.uri); }
    }
    const { checkMedia } = load("scripts/ci/media-probe.ts", new Map(), {
        "./playback-probe": { checkPlayback: async report => {
            report("playing voice");
            report("playing video");
            return { audioMs: 120, videoMs: 210 };
        } },
        "expo-file-system": { File, Paths: { document: "test" } },
        "@/utils/files": { digestBytes: async bytes => { assert.equal(bytes, captured); return "digest"; } },
        "@/utils/localMedia": {
            async temporaryMedia(bytes) {
                existing.set("source", bytes);
                return { uri: "source", dispose: () => existing.delete("source") };
            },
            async prepareLibrary([asset], remaining) {
                assert.equal(remaining, 1);
                assert.equal(asset.height, 400);
                existing.delete(asset.uri);
                existing.set("converted", encoded);
                return [{ uri: "converted", size: encoded.byteLength, dispose() {
                    if (!keep) existing.delete("converted");
                } }];
            },
        },
    });
    const check = () => checkMedia({ file: "agenda.png", width: 300, height: 400 }, captured);
    assert.deepEqual({ ...await check() }, {
        source: "agenda.png", sha256: "digest", jpegBytes: 5, audioMs: 120, videoMs: 210,
    });
    assert.deepEqual(steps.splice(0), ["reading photo", "converting photo", "playing voice", "playing video", "saving receipt"]);
    assert.equal(existing.size, 0);
    keep = true;
    await assert.rejects(check, /not released/);
    assert.deepEqual(steps, ["reading photo", "converting photo"]);
    keep = false;
    encoded = new Uint8Array([255, 216, 3]).buffer;
    await assert.rejects(check, /Invalid photo/);
    assert.equal(existing.size, 0);
});

test("the native playback probe requires advancing media and releases failed previews", async () => {
    let seconds = .2;
    let width = 128;
    let loading = 0;
    let videoStatus = "readyToPlay";
    const calls = [];
    const files = new Set();
    const audio = {
        get isLoaded() { return loading-- <= 0; },
        play() { calls.push("audio"); assert.ok(this.muted); assert.ok(loading <= 0); },
        get currentTime() { return seconds; }, duration: 1,
        remove() { calls.push("remove"); },
    };
    const video = {
        get status() { return videoStatus; },
        play() { calls.push("video"); assert.ok(this.muted); },
        currentTime: .3, duration: 1,
        async generateThumbnailsAsync(time) {
            assert.equal(time, .25);
            return [{ width, height: 72, release: () => calls.push("frame") }];
        },
        release() { calls.push("release"); },
    };
    const { checkPlayback } = load("scripts/ci/playback-probe.ts", new Map(), {
        "expo-audio": { createAudioPlayer: () => audio },
        "expo-video": { createVideoPlayer: () => video },
        "expo-constants": { expoConfig: { extra: { captureSamples: { audio: "AA==", video: "AQ==" } } } },
        "base64-js": require("base64-js"),
        "expo-file-system": { File: class { constructor(uri) { this.exists = files.has(uri); } } },
        "@/utils/localMedia": {
            async temporaryMedia(bytes, uri) {
                assert.equal(bytes.byteLength, 1);
                files.add(uri);
                return { uri, dispose: () => files.delete(uri) };
            },
        },
    }, { setTimeout: resolve => resolve() });
    const steps = [];
    const play = () => checkPlayback(stage => steps.push(stage));
    // The sample may still be loading after the old playback deadline.
    loading = 120;
    assert.deepEqual({ ...await play() }, { audioMs: 200, videoMs: 300 });
    assert.deepEqual(steps.splice(0), ["playing voice", "playing video"]);
    assert.deepEqual(calls.splice(0), ["audio", "remove", "video", "frame", "release"]);
    assert.equal(files.size, 0);
    loading = Infinity;
    await assert.rejects(play(), { name: "VoiceLoadTimeout" });
    assert.deepEqual(calls.splice(0), ["remove"]);
    assert.equal(files.size, 0);
    loading = 0;
    videoStatus = "error";
    await assert.rejects(play(), { name: "VideoLoadFailed" });
    assert.deepEqual(calls.splice(0), ["audio", "remove", "release"]);
    assert.equal(files.size, 0);
    videoStatus = "readyToPlay";
    width = 0;
    await assert.rejects(play(), /video size/);
    assert.deepEqual(calls.splice(0), ["audio", "remove", "video", "frame", "release"]);
    assert.equal(files.size, 0);
    seconds = 0;
    await assert.rejects(play(), { name: "VoicePlaybackTimeout", message: /did not advance/ });
    assert.deepEqual(calls, ["audio", "remove"]);
    assert.equal(files.size, 0);
});

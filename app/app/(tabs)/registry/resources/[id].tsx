import { apiFetch } from "@/utils/apiFetch";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useClassData } from "@/data/ClassContext";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import ResourceList from "@/components/resourceList";

type Resource = { id: string; title: string; description: string; type: "link" | "file"; url?: string; name?: string; legacy?: boolean };

export default function ResourcesTab() {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    return <ClassResources key={account.token + ":" + user.settings.activeClassId} />;
}

function ClassResources() {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const network = useNetworkContext();
    const userData = useUserData();
    const account = useAccountData();
    const cls = useClassData();
    const bottom = useSafeAreaInsets().bottom;
    const classid = userData.data.settings.activeClassId;
    const teacher = cls.data.teachers?.some((item: any) => (item._id ?? item) === userData.data.userInfo._id);
    const [resources, setResources] = useState<Resource[]>([]);
    const [cursor, setCursor] = useState<string>();
    const [selected, setSelected] = useState<Resource>();
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [url, setUrl] = useState("");
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const request = useCallback(async (path: string, data: object | FormData) => {
        if (!network.serverPath || !account.data.token) throw new Error("School Manager is unavailable.");
        const multipart = data instanceof FormData;
        const response = await apiFetch(network.serverPath + "/api/resources" + path, {
            method: "POST",
            headers: { Authorization: "Bearer " + account.data.token, ...(multipart ? {} : { "Content-Type": "application/json" }) },
            body: multipart ? data : JSON.stringify(data),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Resource request failed.");
        return body;
    }, [network.serverPath, account.data.token]);

    const load = useCallback(async (next?: string) => {
        setBusy(true);
        try {
            const body = await request("/list", { classid, cursor: next });
            setResources(current => next ? [...current, ...body.resources] : body.resources);
            setCursor(body.nextCursor);
            setError("");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Unable to load resources.");
        } finally {
            setBusy(false);
        }
    }, [classid, request]);

    useEffect(() => {
        if (account.data.xcenter && classid && classid !== "oflclsid") {
            const start = requestAnimationFrame(() => void load());
            return () => cancelAnimationFrame(start);
        }
    }, [load, account.data.xcenter, classid]);

    const saveLink = async () => {
        setBusy(true);
        try {
            await request("/link", { classid, title, description, url });
            reset();
            await load();
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save link."); }
        finally { setBusy(false); }
    };

    const reset = () => { setAdding(false); setTitle(""); setDescription(""); setUrl(""); };

    const upload = async () => {
        try {
            const picked = await DocumentPicker.getDocumentAsync({
                type: ["application/pdf", "image/png", "image/jpeg"], copyToCacheDirectory: true,
            });
            if (picked.canceled) return;
            setBusy(true);
            const file = picked.assets[0];
            const body = new FormData();
            body.append("classid", classid);
            body.append("title", title || file.name);
            body.append("description", description);
            if (Platform.OS === "web" && file.file) body.append("file", file.file);
            else body.append("file", { uri: file.uri, name: file.name, type: file.mimeType } as any);
            await request("/file", body);
            reset();
            await load();
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to upload file."); }
        finally { setBusy(false); }
    };

    const open = async (resource: Resource) => {
        try {
            if (resource.type === "link" && resource.url && /^https?:\/\//i.test(resource.url)) {
                await Linking.openURL(resource.url);
                return;
            }
            if (resource.legacy || !network.serverPath) throw new Error("This file has not yet been migrated.");
            const remote = network.serverPath + "/api/resources/" + classid + "/" + resource.id + "/download";
            const headers = { Authorization: "Bearer " + account.data.token };
            const name = (resource.name ?? "document").replace(/[^a-zA-Z0-9_.-]/g, "_");
            if (Platform.OS === "web") {
                const response = await apiFetch(remote, { headers });
                if (!response.ok) throw new Error("Unable to download file.");
                const blob = URL.createObjectURL(await response.blob());
                const link = document.createElement("a");
                link.href = blob; link.download = name; link.click();
                setTimeout(() => URL.revokeObjectURL(blob), 1000);
            } else {
                if (!FileSystem.cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error("File sharing is unavailable.");
                const result = await FileSystem.downloadAsync(remote, FileSystem.cacheDirectory + resource.id + "-" + name, { headers });
                if (result.status !== 200) throw new Error("Unable to download file.");
                await Sharing.shareAsync(result.uri);
                await FileSystem.deleteAsync(result.uri, { idempotent: true });
            }
        } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to open resource."); }
    };

    return (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bottom + 16, gap: 12 }}
            refreshControl={<RefreshControl refreshing={busy} onRefresh={() => load()} />}>
            {!!error && <Text style={style.text} accessibilityRole="alert">{error}</Text>}
            {(!account.data.xcenter || !classid || classid === "oflclsid") ? (
                <Text style={style.text}>Select a shared class and sign in with X-Center ID to use its resources.</Text>
            ) : <>
                <ResourceList title="Class resources" items={resources.map(resource => ({
                    title: resource.title, description: resource.description, icon: resource.type === "file" ? "file" : "website",
                    onPress: () => setSelected(resource),
                }))} />
                {!!cursor && <Pressable style={style.button} onPress={() => load(cursor)}><Text style={style.buttonText}>Load more</Text></Pressable>}
                {selected && <View style={[style.card, { gap: 8 }]}>
                    <Text style={style.headerText}>{selected.title}</Text>
                    <Text style={style.text}>{selected.description}</Text>
                    <Pressable style={style.button} onPress={() => open(selected)}><Text style={style.buttonText}>{selected.type === "link" ? "Open website" : "Download"}</Text></Pressable>
                </View>}
                {teacher && <Pressable style={style.button} onPress={() => setAdding(!adding)}><Text style={style.buttonText}>{adding ? "Cancel" : "Add resource"}</Text></Pressable>}
                {teacher && adding && <View style={[style.card, { gap: 12 }]}>
                    <TextInput placeholder="Title" accessibilityLabel="Title" value={title} onChangeText={setTitle} maxLength={100} style={[style.text, { padding: 8 }]} />
                    <TextInput placeholder="Description" accessibilityLabel="Description" value={description} onChangeText={setDescription} maxLength={4000} multiline style={[style.text, { padding: 8 }]} />
                    <TextInput placeholder="https://…" accessibilityLabel="Website address" value={url} onChangeText={setUrl} keyboardType="url" autoCapitalize="none" style={[style.text, { padding: 8 }]} />
                    <Pressable style={style.button} disabled={busy || !title.trim() || !url.trim()} onPress={saveLink}><Text style={style.buttonText}>Add link</Text></Pressable>
                    {network.uploadsAllowed && <Pressable style={style.button} disabled={busy} onPress={upload}><Text style={style.buttonText}>Choose file</Text></Pressable>}
                </View>}
                {busy && <ActivityIndicator />}
            </>}
        </ScrollView>
    );
}

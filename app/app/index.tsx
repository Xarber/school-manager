import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Introduction from "@/components/Introduction";
import WebLanding from "@/components/WebLanding";
import { useDebugData } from "@/data/DebugDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager, prepareOfflineData } from "@/data/datamanager";
import { enteredKey, firstScreen, introductionKey, Visit } from "@/data/firstVisit";
import { acknowledgeRelease } from "@/data/releaseHistory";
import { isDesktop } from "@/utils/desktop";

const web = Platform.OS === "web" && !isDesktop;

export default function AppEntry() {
    const router = useRouter();
    const { landing, tour } = useLocalSearchParams();
    const user = useUserData();
    const account = useAccountData();
    const debug = useDebugData();
    const [visit, setVisit] = useState<Visit>();
    const [opened, setOpened] = useState(false);
    const pending = useRef(false);
    const existing = debug.data.firstLaunch === true;
    const replay = tour === "1" ? "tour" : landing === "1" && !opened ? "landing" : undefined;
    const ready = !!visit && !user.loading && !debug.loading && !account.loading;
    const screen = ready && firstScreen(visit, web, existing, replay);

    useEffect(() => {
        let active = true;
        AsyncStorage.multiGet([enteredKey, introductionKey]).then(values => {
            if (active) setVisit({ entered: values[0][1] === "yes", introduced: values[1][1] === "yes" });
        }).catch(() => {
            if (active) setVisit({ entered: false, introduced: false });
        });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        if (screen === "home" && !pending.current) router.replace("/(tabs)/home");
    }, [router, screen]);

    // Replaying the tour or revisiting About from Settings must leave the
    // stack (including any partially completed forms underneath it) intact.
    const leave = () => {
        if ((tour === "1" || landing === "1") && router.canGoBack()) router.back();
        else router.replace("/(tabs)/home");
    };

    const open = async () => {
        if (pending.current || !visit) return;
        pending.current = true;
        await AsyncStorage.setItem(enteredKey, "yes").catch(() => {});
        const next = { ...visit, entered: true };
        if (firstScreen(next, web, existing) === "home") return leave();
        pending.current = false;
        setVisit(next);
        setOpened(true);
    };

    const finish = async () => {
        if (pending.current) return;
        pending.current = true;
        if (tour !== "1") {
            await Promise.allSettled([AsyncStorage.setItem(introductionKey, "yes"), acknowledgeRelease()]);
            if (!account.data.active && !user.data.settings.activeClassId) {
                try {
                    await prepareOfflineData({ userInfo: user.data.userInfo, keys: DataManager.classData });
                    await user.save({ ...user.data, settings: { ...user.data.settings, activeClassId: DataManager.classData.offline } });
                } catch {
                    // A blocked browser store must not trap a visitor in the tour.
                    // Home reports unavailable records and offers another load.
                }
            }
        }
        leave();
    };

    if (screen === "landing") return <WebLanding open={open} />;
    if (screen === "tour") return <Introduction complete={finish} />;
    return null;
}

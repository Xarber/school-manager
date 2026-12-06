import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { SplashScreen, useLocalSearchParams, useRouter } from "expo-router";
import Introduction from "@/components/Introduction";
import WebLanding from "@/components/WebLanding";
import { useAppLockContext } from "@/constants/AuthContext";
import { useDebugData } from "@/data/DebugDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager, prepareOfflineData } from "@/data/datamanager";
import { acknowledgeRelease } from "@/data/releaseHistory";

const enteredKey = "schoolmanager.web.entered";
const introductionKey = "schoolmanager.introduction.completed";
void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function AppEntry() {
    const router = useRouter();
    const { landing, tour } = useLocalSearchParams();
    const user = useUserData();
    const account = useAccountData();
    const debug = useDebugData();
    const { setIsAuthenticated, firstUnlock } = useAppLockContext();
    const [preferences, setPreferences] = useState<{ entered: boolean; introduced: boolean }>();
    const showLanding = Platform.OS === "web" && tour !== "1" && (landing === "1" || !preferences?.entered);
    const showTour = tour === "1" || (!preferences?.introduced && debug.data.firstLaunch !== true);

    useEffect(() => {
        AsyncStorage.multiGet([enteredKey, introductionKey]).then(values =>
            setPreferences({ entered: values[0][1] === "yes", introduced: values[1][1] === "yes" }),
        ).catch(() => setPreferences({ entered: false, introduced: false }));
    }, []);

    const ready = Boolean(preferences) && !user.loading && !debug.loading && !account.loading;
    useEffect(() => {
        if (!ready) return;
        void SplashScreen.hideAsync().catch(() => {});
        if (!showLanding && !showTour) {
            if (user.data.settings?.appLock && !firstUnlock) setIsAuthenticated(false);
            router.replace("/(tabs)/home");
        }
    }, [firstUnlock, ready, router, setIsAuthenticated, showLanding, showTour, user.data.settings?.appLock]);

    const open = async () => {
        await AsyncStorage.setItem(enteredKey, "yes").catch(() => {});
        if (landing === "1" && (preferences?.introduced || debug.data.firstLaunch === true)) {
            router.replace("/(tabs)/home");
        } else {
            setPreferences({ entered: true, introduced: Boolean(preferences?.introduced) });
            if (landing === "1") router.setParams({ landing: undefined });
        }
    };

    const finish = async () => {
        if (tour !== "1") {
            await AsyncStorage.setItem(introductionKey, "yes").catch(() => {});
            await acknowledgeRelease().catch(() => {});
            if (!account.data.active && !user.data.settings.activeClassId) {
                await prepareOfflineData({ userInfo: user.data.userInfo, keys: DataManager.classData }).catch(() => {});
                await user.save({ ...user.data, settings: { ...user.data.settings, activeClassId: DataManager.classData.offline } });
            }
        }
        router.replace("/(tabs)/home");
    };

    if (!ready) return null;
    if (showLanding) return <WebLanding open={open} />;
    if (showTour) return <Introduction complete={finish} />;
    return null;
}

import { DeveloperLifecycle } from "@/components/DeveloperGate";
import { apiFetch, onSessionExpired } from "@/utils/apiFetch";
import { UpdateChecks } from "@/components/UpdateControls";
import LauncherIcons from "@/components/LauncherIcons";
import DeviceShortcuts from "@/components/DeviceShortcuts";
import { readAccount, writeAccount } from "@/utils/accountStorage";
import { serializeSessionChange } from "@/utils/sessionChange";
import HtmlHead from "@/components/HtmlHead";
import { AlertProvider, useAlert } from "@/components/alert/AlertContext";
import { AppLockProvider } from "@/constants/AuthContext";
import { LanguageProvider } from "@/constants/LanguageContext";
import { NetworkProvider, useNetworkContext } from "@/constants/NetworkContext";
import { ThemeProvider as ContextThemeProvider } from "@/constants/ThemeContext";
import { createNavigationTheme, hasGradientBackground } from "@/constants/colors";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { AccountDataProvider, useAccountData } from "@/data/AccountDataContext";
import { ClassDataProvider } from "@/data/ClassContext";
import { ClassmateDataProvider } from "@/data/ClassmateDataContext";
import { ComunicationDataProvider } from "@/data/ComunicationMapContext";
import { DebugDataProvider } from "@/data/DebugDataContext";
import { HomeworkDataProvider } from "@/data/HomeworkMapContext";
import { LessonDataProvider } from "@/data/LessonMapContext";
import { LessonScheduleDataProvider } from "@/data/LessonScheduleContext";
import { SubjectDataProvider } from "@/data/SubjectMapContext";
import { SearchDraftProvider } from "@/data/SearchDraftContext";
import { RecordDemandProvider } from "@/data/recordDemand";
import { PersonalProvider } from "@/data/PersonalContext";
import { UserDataProvider } from "@/data/UserDataContext";
import { DataManager } from "@/data/datamanager";
import { clearAccountCache, ensureBackgroundSyncRegistered, startForegroundSync } from "@/data/sync";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";
import { ThemeProvider } from "expo-router/react-navigation";
import { LinearGradient } from "expo-linear-gradient";
import { Stack, usePathname, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TextSizeProvider } from "@/components/Typography";

// Expo Router 58 supplies zero web insets for streaming hydration. This
// single-page export can measure its mounted frame, including on rotation.
const AppFrame = Platform.OS === "web" ? SafeAreaProvider : View;

function InvalidTokenHandler() {
  const alert = useAlert();
  const router = useRouter();

  useEffect(() => onSessionExpired(token => serializeSessionChange(async () => {
    const key = DataManager.accountData.app;
    const account = await readAccount(key);
    if (!account.active || account.token !== token) return;
    if (!await writeAccount(key, { active: false, token: "" }, token)) return;
    await clearAccountCache(account).catch(() => {});
    alert.show({
      title: i18n.t("components.session.invalidToken.title"),
      message: i18n.t("components.session.invalidToken.description"),
      actions: [
        {
          title: i18n.t("components.session.invalidToken.login"),
          onPress: () => {
            alert.hide();
            router.push("/welcome/account/login");
          },
        },
        {
          title: i18n.t("components.session.invalidToken.dismiss"),
          onPress: alert.hide,
        },
      ],
    });
  }).catch(() => alert.show({
    title: i18n.t("components.session.invalidToken.title"),
    message: i18n.t("accountSync.sessionFailed"),
    actions: [{ title: i18n.t("commonActions.close"), onPress: alert.hide }],
  }))), [alert, router]);

  return null;
}

const SESSION_RENEWAL_INTERVAL_MS = 24 * 60 * 60 * 1000;
const SESSION_RENEWAL_COOLDOWN_MS = 60 * 1000;

function SessionRenewal() {
  const accountData = useAccountData();
  const network = useNetworkContext();
  const path = usePathname();
  const signingIn = path.startsWith("/welcome/account/") || path.startsWith("/passkeys/");
  const lastRenewalRef = useRef(0);

  useEffect(() => {
    // The linking screen is already using a fresh legacy proof. Renewing
    // it on return could replace the new cookie a second time.
    const account = accountData.data;
    if (signingIn || account.xcenter || !account.active || !account.token) return;
    if (!network.serverPath || network.serverReachable !== true) return;
    let active = true;
    const renewSession = () => serializeSessionChange(async () => {
      if (Date.now() - lastRenewalRef.current < SESSION_RENEWAL_COOLDOWN_MS) return;

      try {
        if (!active || (await readAccount(DataManager.accountData.app)).token !== account.token) return;
        const response = await apiFetch(`${network.serverPath}/api/account/sessions/current/renew`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${account.token}`,
            ...getSessionMetadataHeaders(),
          },
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.success || typeof result.token !== "string") return;

        const renewedAccount = { ...account, token: result.token };
        if (!await writeAccount(DataManager.accountData.app, renewedAccount, account.token)) return;
        lastRenewalRef.current = Date.now();
      } catch {
        // Offline starts are retried after the network or app state changes.
      }
    });

    void renewSession();
    const interval = setInterval(() => void renewSession(), SESSION_RENEWAL_INTERVAL_MS);
    const appStateSubscription = AppState.addEventListener("change", state => {
      if (state === "active") void renewSession();
    });

    return () => {
      active = false;
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [accountData.data, signingIn, network.serverPath, network.serverReachable]);

  return null;
}

function AppLayout() {
  const theme = useTheme();
  const navTheme = useMemo(() => createNavigationTheme(theme), [theme]);
  const reduceMotion = useReducedMotion();

  return (
    <AppFrame style={{ flex: 1, backgroundColor: theme.background }}>
      {hasGradientBackground(theme) && (
        <LinearGradient
          pointerEvents="none"
          colors={theme.appThemeGradient.colors}
          start={theme.appThemeGradient.start}
          end={theme.appThemeGradient.end}
          style={[StyleSheet.absoluteFill, { opacity: theme.appThemeGradient.opacity ?? 1 }]}
        />
      )}
      <ThemeProvider value={navTheme}>
        <AppLockProvider>
          <HtmlHead
            manifest={i18n.t("components.rootlayout.manifest")}
            title={i18n.t("components.rootlayout.title")}
            description={i18n.t("components.rootlayout.description")}
            site_name={i18n.t("components.rootlayout.sitename")}
            image={i18n.t("components.rootlayout.banner")}
          />
          <StatusBar style={theme.type === "dark" ? "light" : "dark"} />
          <DeveloperLifecycle />
          <LauncherIcons />
          <SyncBootstrap />
          <DeviceShortcuts />
          <SearchDraftProvider>
            <Stack screenOptions={{
              headerShown: false, contentStyle: { backgroundColor: "transparent" },
              ...(reduceMotion && { animation: "none" as const }),
            }} />
          </SearchDraftProvider>
          <UpdateChecks />
        </AppLockProvider>
      </ThemeProvider>
    </AppFrame>
  );
}

function SyncBootstrap() {
  const { serverReachable } = useNetworkContext();
  useEffect(() => { void ensureBackgroundSyncRegistered(); }, []);
  useEffect(() => startForegroundSync(serverReachable === true), [serverReachable]);

  return null;
}

export default function RootLayout() {
  return (
    <NetworkProvider>
      <AccountDataProvider>
        <DebugDataProvider>
          <UserDataProvider>
            <RecordDemandProvider>
              <PersonalProvider>
                <ClassDataProvider>
                  <ClassmateDataProvider>
                    <SubjectDataProvider>
                      <ComunicationDataProvider>
                        <LessonDataProvider>
                          <LessonScheduleDataProvider>
                            <HomeworkDataProvider>
                              <ContextThemeProvider>
                                <LanguageProvider>
                                  <AlertProvider>
                                    <InvalidTokenHandler />
                                    <SessionRenewal />
                                    <TextSizeProvider>
                                      <AppLayout />
                                    </TextSizeProvider>
                                  </AlertProvider>
                                </LanguageProvider>
                              </ContextThemeProvider>
                            </HomeworkDataProvider>
                          </LessonScheduleDataProvider>
                        </LessonDataProvider>
                      </ComunicationDataProvider>
                    </SubjectDataProvider>
                  </ClassmateDataProvider>
                </ClassDataProvider>
              </PersonalProvider>
            </RecordDemandProvider>
          </UserDataProvider>
        </DebugDataProvider>
      </AccountDataProvider>
    </NetworkProvider>
  );
}

import Loading from "@/components/Loading";
import { apiFetch } from "@/utils/apiFetch";
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNetworkContext } from '@/constants/NetworkContext';
import { Platform, View, Text, TextInput, TouchableOpacity } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import {
    startRegistration,
    startAuthentication
} from "@simplewebauthn/browser";
import createStyling from "@/constants/styling";
import { useTheme } from '@/constants/useThemes';
import { Ionicons, Octicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import i18n from '@/constants/i18n';
import { useAccountData } from '@/data/AccountDataContext';
import { DataManager } from "@/data/datamanager";
import { LoggedInPage } from '../welcome/account/[action]';
import { getSessionMetadataHeaders } from '@/utils/deviceInfo';
import { AlertProps } from '@/components/alert/AlertContext';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AlertElement } from '@/components/alert/alertElement';

export default function PasskeysPage() {
  const network = useNetworkContext();
  const theme = useTheme();
  const [healthCheckPassed, setHealthCheck] = useState<undefined | boolean>(undefined);
  const [loading, setLoading] = useState<boolean>(false);
  const [registeredPasskey, setRegisteredPasskey] = useState<{ id: string; name: string } | null>(null);
  const [renameName, setRenameName] = useState("");
  const commonStyle = createStyling.createCommonStyles(theme);
  const welcomeStyles = createStyling.createWelcomescreenStyles(theme);
  const params = useLocalSearchParams();
  const fragmentParams = Platform.OS === "web" && typeof window !== "undefined"
    ? new URLSearchParams(window.location.hash.slice(1))
    : null;
  const autoStart = params.autoStart === "true";
  const autoStartedRef = useRef(false);
  const action = params.action as string;

  const exchangeCode =
    typeof params.exchangeCode === "string"
      ? params.exchangeCode
      : fragmentParams?.get("exchangeCode") ?? undefined;

  const exchangeApi =
    typeof params.exchangeApi === "string"
      ? params.exchangeApi
      : fragmentParams?.get("exchangeApi") ?? undefined;

  const passkeyServerPath =
    exchangeCode && exchangeApi
      ? exchangeApi
      : network.serverPath;

  const [step, setStep] = useState<"start" | "run" | "complete">("start");
  const accountData = useAccountData();
  const canAdd = action !== "add" || (accountData.data.active && !accountData.data.xcenter) || (Platform.OS === "web" && !!exchangeCode);
  const canLogin = action !== "login" || !accountData.data.active || (Platform.OS === "web" && !!exchangeCode);
  const router = useRouter();
  const alertRef = useRef<{ show: (props: AlertProps) => void; hide: () => void} | null>(null);
  const show = (props: AlertProps) => alertRef.current?.show(props);

  useEffect(() => {
    let active = true;

    async function checkAvailability() {
      if (!network.ready || !network.isOnline || !network.serverReachable || !network.serverPath) {
        return false;
      }
      if (Platform.OS === "web"
          && (typeof window === "undefined" || typeof window.PublicKeyCredential === "undefined")) {
        return false;
      }

      try {
        const response = await apiFetch(`${network.serverPath}/api/passkeys/get`, { method: "POST" });
        if (!response.ok) return false;

        const data: { data?: { available?: boolean } } = await response.json();
        return data.data?.available === true;
      } catch {
        return false;
      }
    }

    checkAvailability().then(result => {
      if (active) setHealthCheck(result);
    });

    return () => {
      active = false;
    };
  }, [
    network.ready,
    network.isOnline,
    network.serverReachable,
    network.serverPath,
  ]);

  function redirectToNative(result: { exchangeCode?: string; callbackUrl?: string }) {
    if (!exchangeCode) return false;
    if (!result.exchangeCode || !result.callbackUrl) {
      throw new Error("The server did not return a native exchange result");
    }

    const callback = new URL(result.callbackUrl);
    callback.searchParams.set("exchangeCode", result.exchangeCode);
    window.location.replace(callback.toString());
    return true;
  }

  async function registerPasskey() {
    if (!passkeyServerPath) return false; // Server not ready

    const token = accountData.data.token;
    if (!exchangeCode && !token) return false; // User not authenticated

    // Get passkey options
    const optionsResponse = await apiFetch(`${passkeyServerPath}/api/passkeys/add`, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
      },
      body: JSON.stringify({
        mode: "options",
        exchangeCode,
      }),
    });
    const optionsJson = await optionsResponse.json();
    if (!optionsResponse.ok || !optionsJson.success) {
      throw new Error(
        optionsJson.error ?? "Could not get passkey options",
      );
    }
    const { challengeId, data: options } = optionsJson;

    // Create the passkey
    const credential = await startRegistration({ optionsJSON: options });
    const verifyResponse = await apiFetch(`${passkeyServerPath}/api/passkeys/add`, {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
      },
      body: JSON.stringify({
        mode: "verify",
        challengeId,
        credential,
      })
    });
    const verifyJson = await verifyResponse.json();
    if (!verifyResponse.ok || !verifyJson.success) {
      throw new Error(
        verifyJson.error ?? "Passkey verification failed",
      );
    }

    if (Platform.OS === "web" && redirectToNative(verifyJson)) {
      return true;
    }

    return verifyJson; // Passkey registered
  }

  async function authenticatePasskey() {
    if (!passkeyServerPath) return false; // Server not ready
    
    // Get passkey options
    const optionsResponse = await apiFetch(`${passkeyServerPath}/api/passkeys/update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
      },
      body: JSON.stringify({
        mode: "options",
        exchangeCode,
      }),
    });
    const optionsJson = await optionsResponse.json();
    if (!optionsResponse.ok || !optionsJson.success) {
      throw new Error(
        optionsJson.error ?? "Could not get passkey options",
      );
    }
    const { challengeId, data: options } = optionsJson;

    // Authenticate with the passkey
    const credential = await startAuthentication({ optionsJSON: options });
    const verifyResponse = await apiFetch(`${passkeyServerPath}/api/passkeys/update`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
      },
      body: JSON.stringify({
        mode: "verify",
        challengeId,
        credential,
      }),
    });
    const verifyJson = await verifyResponse.json();
    if (!verifyResponse.ok || !verifyJson.success) {
      throw new Error(
        verifyJson.error ?? "Passkey verification failed",
      );
    }

    if (Platform.OS === "web" && redirectToNative(verifyJson)) {
      return true;
    }

    return verifyJson; // Authenticated
  }

  async function runNativeExchange() {
    if (!network.serverPath || (action !== "add" && action !== "login")) return false;

    const callbackUrl = AuthSession.makeRedirectUri({
      scheme: "schoolmanager",
      path: `passkeys/${action}`,
    });
    const token = accountData.data.token;
    const verifierBytes = await Crypto.getRandomBytesAsync(32);
    const codeVerifier = Array.from(verifierBytes)
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("");
    const codeChallenge = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      codeVerifier,
    );

    const startResponse = await apiFetch(`${network.serverPath}/api/passkeys/exchange/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
        ...(action === "add" && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, callbackUrl, codeChallenge }),
    });
    const startJson = await startResponse.json();
    if (!startResponse.ok || !startJson.success || !startJson.browserUrl) {
      throw new Error(startJson.error ?? "Could not start passkey exchange");
    }

    const browserResult = await WebBrowser.openAuthSessionAsync(
      startJson.browserUrl,
      callbackUrl,
    );
    if (browserResult.type !== "success") return false;

    const resultCode = new URL(browserResult.url).searchParams.get("exchangeCode");
    if (!resultCode) throw new Error("Missing passkey result code");

    const completeResponse = await apiFetch(`${network.serverPath}/api/passkeys/exchange/complete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getSessionMetadataHeaders(),
        ...(action === "add" && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ action, exchangeCode: resultCode, codeVerifier }),
    });
    const completeJson = await completeResponse.json();
    if (!completeResponse.ok || !completeJson.success) {
      throw new Error(completeJson.error ?? "Could not complete passkey exchange");
    }

    return completeJson;
  }

  async function runStep() {
    setLoading(true);

    try {
      const result = Platform.OS === "web"
        ? (action === "add" ? await registerPasskey() : await authenticatePasskey())
        : await runNativeExchange();

      if (!result) return;

      if (action === "login" && typeof result !== "boolean") {
        const saved = await accountData.save({
          ...DataManager.accountData.default,
          active: true,
          username: result.email,
          token: result.token,
        });

        if (!saved) throw new Error(i18n.t("accountSync.sessionFailed"));
        router.replace("/welcome/account/link");
        return;
      }

      if (action === "add" && typeof result !== "boolean") {
        if (!result.data?.id || !result.data?.name) {
          throw new Error("The server did not return the registered passkey");
        }
        setRegisteredPasskey(result.data);
      }

      setStep("complete");
    } catch (error) {
      const alreadyRegistered = action === "add"
        && error instanceof Error
        && error.name === "InvalidStateError";

      show({
        title: i18n.t(alreadyRegistered
          ? "passkeys.add.alreadyRegistered.title"
          : "passkeys.error.title"),
        message: i18n.t(alreadyRegistered
          ? "passkeys.add.alreadyRegistered.description"
          : "passkeys.error.description"),
      });
    } finally {
      setLoading(false);
    }
  }

  const startLogin = useEffectEvent(runStep);
  useEffect(() => {
    if (!autoStart || Platform.OS === "web") return;
    if (autoStartedRef.current) return;

    if (
      action !== "login" ||
      !network.ready ||
      !network.isOnline ||
      !network.serverReachable ||
      healthCheckPassed !== true
    ) {
      return;
    }

    const start = requestAnimationFrame(() => {
      autoStartedRef.current = true;
      void startLogin();
    });
    return () => cancelAnimationFrame(start);
  }, [
    autoStart,
    action,
    network.ready,
    network.isOnline,
    network.serverReachable,
    healthCheckPassed,
  ]);

  if (action !== "add" && action !== "login") return <InvalidAction/>;

  switch (step) {
    case "start": 
      return (
        <View style={[commonStyle.dashboardSection, {flex: 1}]}>
          <View style={{ alignItems: "center", justifyContent: "center", gap: 30, flex: 1 }}>
            <Octicons name="passkey-fill" size={70} color={theme.primary} />

            <View style={{ gap: 10 }}>
              <Text style={[commonStyle.headerText, {textAlign: "center"}]}>{i18n.t(`passkeys.${action}.title`)}</Text>
              <Text style={[commonStyle.text, {textAlign: "center"}]}>{i18n.t(`passkeys.${action}.description`)}</Text>
            </View>

            <View style={[commonStyle.dashboardSectionContainer, { backgroundColor: "rgba(255, 0, 0, 0.3)", borderWidth: 1, borderColor: "rgba(255, 0, 0, 1)", borderRadius: 10, flexDirection: "row", alignItems: "center" }, (healthCheckPassed === false ? {  } : { display: "none" })]}>
              <Ionicons name="warning-outline" size={30} color="rgba(255, 0, 0, 1)" />
              <Text style={commonStyle.text}>{i18n.t(`passkeys.unavailable.warning`)}</Text>
            </View>

            <View style={[commonStyle.dashboardSectionContainer, { backgroundColor: "rgba(255, 0, 0, 0.3)", borderWidth: 1, borderColor: "rgba(255, 0, 0, 1)", borderRadius: 10, flexDirection: "row", alignItems: "center" }, (!accountData.loading && !canAdd ? {  } : { display: "none" })]}>
              <Ionicons name="warning-outline" size={30} color="rgba(255, 0, 0, 1)" />
              <Text style={commonStyle.text}>{i18n.t(`passkeys.notloggedin.warning`)}</Text>
            </View>

            <View style={[commonStyle.dashboardSectionContainer, { backgroundColor: "rgba(255, 0, 0, 0.3)", borderWidth: 1, borderColor: "rgba(255, 0, 0, 1)", borderRadius: 10, flexDirection: "row", alignItems: "center" }, (!accountData.loading && !canLogin ? {  } : { display: "none" })]}>
              <Ionicons name="warning-outline" size={30} color="rgba(255, 0, 0, 1)" />
              <Text style={commonStyle.text}>{i18n.t(`passkeys.alreadyloggedin.warning`)}</Text>
            </View>
          </View>

          <View style={welcomeStyles.actions}>
              <TouchableOpacity disabled={!network.ready || !network.isOnline || !network.serverReachable || !healthCheckPassed || !canAdd || !canLogin} style={[welcomeStyles.actionsButton, (!network.ready || !network.isOnline || !network.serverReachable || !healthCheckPassed || !canAdd || !canLogin) ? { backgroundColor: theme.disabled } : null]} onPress={() => runStep()}>
                  {(network.ready && healthCheckPassed !== undefined && !loading) ?
                      <Text style={welcomeStyles.actionsButtonText}>{healthCheckPassed === true && canAdd && canLogin ? i18n.t(`passkeys.${action}.continue`) : i18n.t(`passkeys.unavailable.button`)}</Text>
                      : <Loading size="small" color={theme.text} />
                  }
              </TouchableOpacity>
          </View>
          <AlertElement ref={alertRef} />
        </View>
      );
    case "complete":
      if (action === "login") return (
          <SafeAreaView
              style={{flex: 1}}
              edges={["bottom", "left", "right", "top"]}
          >
              <LoggedInPage />
              <AlertElement ref={alertRef} />
          </SafeAreaView>
      );
      else if (action === "add") return (
        <View style={[commonStyle.dashboardSection, {flex: 1}]}>
          <View style={{ alignItems: "center", justifyContent: "center", gap: 30, flex: 1 }}>
            <Ionicons name="checkmark-outline" size={70} color={theme.primary} />

            <View style={{ gap: 10 }}>
              <Text style={[commonStyle.headerText, {textAlign: "center"}]}>{i18n.t(`passkeys.${action}.success.title`)}</Text>
              <Text style={[commonStyle.text, {textAlign: "center"}]}>{i18n.t(`passkeys.${action}.success.description`)}</Text>
            </View>

            <View style={{ gap: 8 }}>
              <Text style={commonStyle.text}>{i18n.t("passkeys.add.name.label")}</Text>
              <TextInput
                value={renameName}
                onChangeText={setRenameName}
                maxLength={100}
                autoCapitalize="sentences"
                placeholder={registeredPasskey?.name ?? "Passkey"}
                placeholderTextColor={theme.disabled}
                style={welcomeStyles.bottomViewBodyInput}
              />
            </View>
          </View>

          <View style={welcomeStyles.actions}>
              <TouchableOpacity disabled={loading} style={[welcomeStyles.actionsButton, loading && { opacity: 0.6 }]} onPress={async () => {
                if (!registeredPasskey || !passkeyServerPath) return;
                const requestedName = renameName.trim();

                setLoading(true);
                try {
                  if (requestedName && requestedName !== registeredPasskey.name) {
                    const renameResponse = await apiFetch(`${passkeyServerPath}/api/passkeys/rename`, {
                      method: "POST",
                      headers: {
                        Authorization: `Bearer ${accountData.data.token}`,
                        "Content-Type": "application/json",
                      },
                      body: JSON.stringify({
                        passkeyId: registeredPasskey.id,
                        name: requestedName,
                      }),
                    });
                    const renameJson = await renameResponse.json();
                    if (!renameResponse.ok || !renameJson.success) {
                      throw new Error(renameJson.error ?? "Could not rename passkey");
                    }
                  }

                  router.dismiss();
                } catch (error) {
                  console.error("Could not rename passkey", error);
                  show({
                    title: i18n.t("passkeys.error.title"),
                    message: i18n.t("passkeys.error.description"),
                  });
                } finally {
                  setLoading(false);
                }
              }}>
                {loading
                  ? <Loading size="small" color={theme.text} />
                  : <Text style={welcomeStyles.actionsButtonText}>{i18n.t(`passkeys.${action}.success.continue`)}</Text>}
              </TouchableOpacity>
          </View>
          <AlertElement ref={alertRef} />
        </View>
      );
      break;
    default:
      return <InvalidAction/>;
  }

}

function InvalidAction() {
  const theme = useTheme();
  const commonStyle = createStyling.createCommonStyles(theme);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20 }}>
      <Ionicons name="warning-outline" size={50} color={theme.text} />
      <Text style={commonStyle.headerText}>{i18n.t(`passkeys.invalidaction.title`)}</Text>
      <Text style={commonStyle.text}>{i18n.t(`passkeys.invalidaction.description`)}</Text>
    </View>
  )
}

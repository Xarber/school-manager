import Constants from "expo-constants";
import { nativeBuildVersion } from "expo-application";

const config = Constants.expoConfig;
const extra = config?.extra?.build;
export type Channel = "development" | "alpha" | "beta" | "stable";

export const buildInfo = {
    version: config?.version || "",
    number: (Constants.appOwnership !== "expo" && nativeBuildVersion) || extra?.number || null,
    identity: (extra?.noteIdentity || config?.version || "") as string,
    delivery: (extra?.delivery || null) as string | null,
    channel: (extra?.channel || "development") as Channel,
    variant: extra?.variant || "development",
    revision: extra?.revision as string | null,
    date: extra?.date as string | null,
    environment: Constants.executionEnvironment,
};

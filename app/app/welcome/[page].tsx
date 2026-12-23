import { Redirect, useLocalSearchParams } from "expo-router";
import { useAccountData } from "@/data/AccountDataContext";

// Preserve saved links from the old onboarding flow. The root owns the tour,
// and guest details now use one editor that checks whether the save succeeded.
export default function PreviousWelcomeLink() {
    const { page } = useLocalSearchParams();
    const account = useAccountData();
    if (account.loading) return null;
    if (page === "start") return <Redirect href={{ pathname: "/", params: { tour: "1" } }} />;
    if (page === "setname" || page === "setsurname") return <Redirect href="/profile/profiledata" />;
    if (page === "restore" && !account.data.active) return <Redirect href="/welcome/account/login" />;
    if (page === "notifications") return <Redirect href="/profile/settings/notifications" />;
    return <Redirect href="/home" />;
}

import { HandoffProvider } from "@/components/AppleHandoff";
import MainTabs from "@/components/MainTabs";
import { WhatsNew } from "@/components/ReleaseNotes";

export default function TabLayout() {
    return (
        <HandoffProvider>
            <MainTabs />
            <WhatsNew />
        </HandoffProvider>
    );
}

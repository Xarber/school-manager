// SPDX-License-Identifier: AGPL-3.0-only
import { Href, router } from "expo-router";
import { useAccountData } from "@/data/AccountDataContext";
import { assignmentText, destinations, Screen, TaskDraft } from "@/data/searchActions";
import { useSearchDraft } from "@/data/SearchDraftContext";
import { useRoster } from "@/data/useRegister";
import { Note } from "./SchoolControls";
import { OptionLine } from "./OptionList";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("searchActions." + key);
const routes = {
    calendar: ["calendar-outline", "/calendar"],
    timetable: ["time-outline", "/registry/schedule"],
    homework: ["create-outline", "/registry/homework"],
    lessons: ["book-outline", "/registry/lessons/all"],
    bookings: ["calendar-number-outline", "/registry/lessons/all?view=scheduled"],
    grades: ["ribbon-outline", "/registry/grades"],
    notices: ["megaphone-outline", "/registry/comunications/all"],
    chat: ["chatbubbles-outline", "/profile/chat"],
    schools: ["school-outline", "/profile/schools"],
    planner: ["journal-outline", "/registry/planner"],
    appearance: ["color-palette-outline", "/profile/settings/appearance"],
    settings: ["settings-outline", "/profile/settings/all"],
    subjects: ["library-outline", "/profile/class/all"],
    profile: ["person-outline", "/profile"],
    study: ["pencil-outline", "/ai/chat/new"],
} as const;

export function ScreenSuggestion({ screen }: { screen: Screen }) {
    const { data: account } = useAccountData();
    const { classid, local } = useRoster();
    const [icon, path] = routes[screen];
    const managed = account.active && account.xcenter;
    if (!managed && (screen === "chat" || screen === "schools")) {
        return <Note>{i18n.t("commonActions.signInRequired")}</Note>;
    }
    if ((!managed || !classid || local) && ["notices", "bookings", "grades"].includes(screen)) {
        return <Note>{i18n.t("commonActions.chooseClass")}</Note>;
    }

    const href: Href = screen === "subjects" && classid
        ? { pathname: "/profile/class/[id]", params: { id: classid, page: "subjects" } }
        : path;
    return <OptionLine title={t(screen)} icon={icon} onPress={() => router.push(href, { withAnchor: true })} />;
}

export function TaskSuggestion({ task, source }: { task: TaskDraft; source?: string }) {
    const { open } = useSearchDraft();
    const { classid, local, teacher, name, loading } = useRoster();
    const actions = destinations(task.kind, teacher, local);
    if (loading && !classid) return <Note>{i18n.t("commonActions.loading")}</Note>;
    if (source !== undefined && source !== classid) return <Note>{t("otherClass")}</Note>;
    if (!actions.length) return <Note>{t("teacherOnly")}</Note>;

    return (
        <>
            {actions.map(destination => {
                const personal = destination === "personal";
                const size = personal ? task.description.length : assignmentText(task).description.length;
                if (size > (personal ? 20000 : 8000)) {
                    return <Note key={destination} alert>{t(personal ? "long" : "longClass")}</Note>;
                }
                return <OptionLine key={destination} title={t(personal ? "personal" : local ? "local" : "share")}
                    detail={personal || local ? i18n.t("study.kind." + task.kind) : name}
                    icon={personal ? "lock-closed-outline" : local ? "create-outline" : "people-outline"}
                    onPress={() => open(task, destination, classid)} />;
            })}
        </>
    );
}

import { View } from "react-native";
import { SurfaceTheme } from "@/constants/ThemeContext";
import i18n from "@/constants/i18n";
import { SampleFeature, samples } from "@/data/samples";
import { worksheet } from "@/data/study";
import { addDays } from "@/utils/schoolDates";
import { AgendaDay } from "./Agenda";
import { ChatHeader, ClassTabs, useChatColors } from "./ChatIdentity";
import ChatComposer from "./ChatComposer";
import SchoolPost from "./SchoolPost";
import PostComposer from "./PostComposer";
import { Bubble } from "./MessageBubble";
import { ChooseSlot } from "./ExamSchedule";
import GradeGoal from "./GradeGoal";
import MonthGrid from "./MonthGrid";
import { ResultLine } from "./Results";
import { Section } from "./SchoolControls";
import { WorksheetContent } from "./StudyEditor";

const t = (key: string) => i18n.t("samples." + key);
const ignore = () => {};

type Props = {
    feature: SampleFeature;
    theme: "light" | "dark";
    wide: boolean;
};

// Use the real display components, without their account, query, mutation or
// navigation hooks. A preview never has access to a real chat or exam ID.
function Content({ feature, wide }: Omit<Props, "theme">) {
    const { day, agenda, schedule, messages, posts, feedTime, grades } = samples(t);
    const { theme, surface } = useChatColors();
    const sheet = feature === "study" ? worksheet(i18n.locale === "it" ? "it" : "en", t("topic"), t("notes"), "guided") : "";
    const columns = wide && ["agenda", "calendar", "grades"].includes(feature);
    const column = columns ? { flex: 1, minWidth: 0 } : undefined;
    const today = <AgendaDay agenda={agenda} day={day} preview />;

    return (
        <View style={{ backgroundColor: feature === "chat" || feature === "feed" ? surface : theme.background,
            alignItems: "center", padding: wide ? 28 : 16 }}>
            <View style={{ width: "100%", maxWidth: columns ? 1080 : 680, gap: 16, alignItems: "stretch",
                flexDirection: columns ? "row" : "column" }}>
                {feature === "agenda" && <>
                    <View style={column}>{today}</View>
                    {wide && <View style={column}><AgendaDay agenda={agenda} day={addDays(day, 1)} tomorrow preview /></View>}
                </>}
                {feature === "calendar" && <>
                    <View style={column}>
                        <Section><MonthGrid items={agenda.items} day={day} select={ignore} /></Section>
                    </View>
                    {wide && <View style={column}>{today}</View>}
                </>}
                {feature === "booking" && <Section title={i18n.t("examSchedule.title")} icon="calendar-outline">
                    <ChooseSlot schedule={schedule} self="sample:self" disabled={false} now={day.getTime()} book={ignore} />
                </Section>}
                {feature === "chat" && <View>
                    <ChatHeader classTabs conversation={{ kind: "class", title: "4B", target: "sample:class" }}
                        back={ignore} refresh={ignore} />
                    <ClassTabs active="chat" change={ignore} />
                    {messages.map((item, index) => (
                        <Bubble key={item.id} item={item} group older={messages[index - 1]}
                            newer={messages[index + 1]} remove={ignore} busy={false} />
                    ))}
                    <ChatComposer value="" onChange={ignore} onSend={ignore} loading={false} busy={false} readOnly />
                </View>}
                {feature === "feed" && <View>
                    <ChatHeader conversation={{ kind: "school", title: t("academy"), target: "sample:academy" }}
                        back={ignore} refresh={ignore} />
                    {posts.map(item => (
                        <SchoolPost key={item.id} item={item} now={feedTime} busy={false} mention={ignore} remove={ignore} />
                    ))}
                    <PostComposer author="group.4b" value="" readOnly onChange={ignore} onPost={ignore} />
                </View>}
                {feature === "grades" && <>
                    <View style={column}>
                        <Section title={t("physics")} icon="school-outline">
                            {grades.map(grade => <ResultLine key={grade._id} result={grade} />)}
                        </Section>
                    </View>
                    <View style={column}><GradeGoal grades={grades} maximum={10} initialTarget="8.5" /></View>
                </>}
                {feature === "study" && <Section title={t("topic")} icon="reader-outline">
                    <WorksheetContent result={{ title: t("topic"), content: sheet, tool: "exercise", generated: false }} />
                </Section>}
            </View>
        </View>
    );
}

export default function SampleScreen({ theme, ...props }: Props) {
    return <SurfaceTheme scheme={theme}><Content {...props} /></SurfaceTheme>;
}

import { useLocalSearchParams } from "expo-router";
import RegistryList from "@/components/RegistryList";
import { AgendaStatus, HomeworkCompletion } from "@/components/Agenda";
import { Note, Page, Section } from "@/components/SchoolControls";
import { useAgenda } from "@/data/useAgenda";
import { useHomeworkData } from "@/data/HomeworkMapContext";
import EditClasswork from "@/components/EditClasswork";
import i18n from "@/constants/i18n";

function HomeworkDetails({ id }: { id: string }) {
    const agenda = useAgenda("homework");
    const record = useHomeworkData().homeworkMap[id];
    const item = agenda.items.find(entry => entry.kind === "homework" && entry.id === id);
    return (
        <Page title={i18n.t("registry.homework.stack.title")} refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            {item ? (
                <Section title={item.title} icon="book-outline">
                    {!!item.subject && <Note strong>{item.subject}</Note>}
                    <Note>{item.date.toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" })}</Note>
                    {!!item.description && <Note>{item.description}</Note>}
                    <HomeworkCompletion item={item} />
                    {record && <EditClasswork key={item.id} item={item} record={record} />}
                </Section>
            ) : !agenda.loading && <Note>{i18n.t("agenda.missing")}</Note>}
        </Page>
    );
}

export default function HomeworkTab() {
    const { id } = useLocalSearchParams<{ id?: string }>();
    return id ? <HomeworkDetails id={id} /> : <RegistryList kind="homework" />;
}

import { useState } from "react";
import i18n from "@/constants/i18n";
import { School, SchoolEvent } from "@/data/school";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import DateField from "./DateField";

const t = (key: string) => i18n.t("school." + key);

function Editor({ schoolId, event, done, cancel }: {
    schoolId: string; event?: SchoolEvent; done: () => void; cancel: () => void;
}) {
    const [title, setTitle] = useState(event?.title ?? "");
    const [location, setLocation] = useState(event?.location ?? "");
    const [description, setDescription] = useState(event?.description ?? "");
    const [date, setDate] = useState(() => event ? new Date(event.date) : new Date());
    const { request, run, busy, error } = useSchoolAction();
    const save = () => run(async () => {
        await request("schools/event", {
            schoolId, id: event?.id, revision: event?._revision ?? 0,
            title, location, description, date: date.toISOString(),
        });
        done();
    });
    return (
        <Section icon="calendar-outline" title={event ? t("editEvent") : t("newEvent")}>
            <Field label={i18n.t("commonActions.title")} value={title} onChangeText={setTitle} maxLength={120} />
            <DateField label={t("when")} value={date} onChange={setDate} />
            <Field label={t("location")} value={location} onChangeText={setLocation} maxLength={150} />
            <Field label={i18n.t("commonActions.description")} value={description}
                onChangeText={setDescription} multiline maxLength={4000} />
            {!!error && <Note alert>{error}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={cancel} disabled={busy} />
                <Action label={t("publish")} primary icon="checkmark" busy={busy} onPress={save} disabled={!title.trim()} />
            </Row>
        </Section>
    );
}

export default function SchoolEvents({ school }: { school: School }) {
    const schoolId = school.id;
    const events = useSchoolQuery<{ data: SchoolEvent[] }>("schools/events", { schoolId });
    const { request, run, busy, error } = useSchoolAction();
    const [edit, setEdit] = useState<SchoolEvent | "new">();
    const [past, setPast] = useState(false);
    const archive = (event: SchoolEvent) => run(async () => {
        await request("schools/event", { schoolId, id: event.id, remove: true, revision: event._revision });
        events.reload();
    });

    if (edit && school.canPublish) return (
        <Editor schoolId={schoolId} event={edit === "new" ? undefined : edit} cancel={() => setEdit(undefined)}
            done={() => { setEdit(undefined); events.reload(); }} />
    );
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const visible = events.data?.data.filter(item => (new Date(item.date) < today) === past) ?? [];
    if (past) visible.reverse();

    return (
        <>
            <Row>
                <Action label={t("upcoming")} selected={!past} onPress={() => setPast(false)} />
                <Action label={t("past")} selected={past} onPress={() => setPast(true)} />
                {school.canPublish && <Action label={t("newEvent")} primary icon="add-outline" onPress={() => setEdit("new")} />}
            </Row>
            <QueryStatus query={events} />
            {!!error && <Note alert>{error}</Note>}
            {events.data && !visible.length && <Note>{t("noEvents")}</Note>}
            {visible.map(item => (
                <Section key={item.id} icon="calendar-outline" title={item.title}>
                    <Note strong>{new Date(item.date).toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" })}</Note>
                    {!!item.location && <Note>{item.location}</Note>}
                    {!!item.description && <Note>{item.description}</Note>}
                    {school.canPublish && (
                        <Row>
                            <Action label={i18n.t("commonActions.edit")} onPress={() => setEdit(item)} icon="pencil-outline" />
                            <ConfirmAction label={i18n.t("commonActions.remove")} danger prompt={t("removeEvent")}
                                onPress={() => archive(item)} disabled={busy} icon="trash-outline" />
                        </Row>
                    )}
                </Section>
            ))}
        </>
    );
}

import { useState } from "react";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { calendarPath } from "@/data/outbox";
import { School, SchoolEvent } from "@/data/school";
import { useConfirmedDelivery } from "@/data/useConfirmedDelivery";
import { usePendingList } from "@/data/usePendingChanges";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Field, Note, QueryStatus, Row, Section } from "./SchoolControls";
import { PendingRequest } from "./QueuedWork";
import DateField from "./DateField";

const t = (key: string) => i18n.t("school." + key);

function Editor({ schoolId, event, done, cancel }: {
    schoolId: string; event?: SchoolEvent; done: () => void; cancel: () => void;
}) {
    const [title, setTitle] = useState(event?.title ?? "");
    const [location, setLocation] = useState(event?.location ?? "");
    const [description, setDescription] = useState(event?.description ?? "");
    const [date, setDate] = useState(() => event ? new Date(event.date) : new Date());
    const { serverReachable } = useNetworkContext();
    const { run, busy, error } = useSchoolAction();
    const deliver = useConfirmedDelivery(calendarPath);
    const save = () => run(async () => {
        await deliver({
            schoolId, id: event?.id, revision: event?._revision ?? 0,
            title, location, description, date: date.toISOString(),
        });
        done();
    }, cause => cause.status === 409 ? t("eventChanged") : undefined);
    return (
        <Section icon="calendar-outline" title={event ? t("editEvent") : t("newEvent")}>
            <Field label={i18n.t("commonActions.title")} value={title} onChangeText={setTitle} maxLength={120} editable={!busy} />
            <DateField label={t("when")} value={date} onChange={next => { if (!busy) setDate(next); }} />
            <Field label={t("location")} value={location} onChangeText={setLocation} maxLength={150} editable={!busy} />
            <Field label={i18n.t("commonActions.description")} value={description}
                onChangeText={setDescription} editable={!busy} multiline maxLength={4000} />
            {serverReachable === false && <Note>{i18n.t("accountSync.queueHint")}</Note>}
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
    const pending = usePendingList(item => item.path === calendarPath && item.body.schoolId === schoolId, events.reload);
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
                {school.canPublish && <Action label={t("newEvent")} primary icon="add-outline"
                    disabled={!pending.ready} onPress={() => setEdit("new")} />}
            </Row>
            <QueryStatus query={events} />
            {pending.failed && <Note alert>{i18n.t("accountSync.saveFailed")}</Note>}
            {pending.items.map(item => (
                <Section key={item.id} icon="cloud-upload-outline" title={String(item.body.title)}>
                    <PendingRequest item={item} conflict={t("eventChanged")}
                        description={[new Date(String(item.body.date)).toLocaleString(i18n.locale),
                            item.body.location, item.body.description].filter(Boolean).join(" · ")} />
                </Section>
            ))}
            {!!error && <Note alert>{error}</Note>}
            {events.data && !visible.length && <Note>{t("noEvents")}</Note>}
            {visible.map(item => (
                <Section key={item.id} icon="calendar-outline" title={item.title}>
                    <Note strong>{new Date(item.date).toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" })}</Note>
                    {!!item.location && <Note>{item.location}</Note>}
                    {!!item.description && <Note>{item.description}</Note>}
                    {school.canPublish && pending.ready && !pending.items.some(change => change.body.id === item.id) && (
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

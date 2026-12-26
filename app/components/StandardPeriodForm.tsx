import { useState } from "react";
import i18n from "@/constants/i18n";
import type { StandardPeriod } from "@/data/datamanager";
import { templateProblem, weekdays, Weekday } from "@/data/weekPlan";
import { atTime, timeKey } from "@/utils/schoolDates";
import DateField from "./DateField";
import { OptionsList } from "./OptionList";
import { Action, ConfirmAction, Note, Row, Section } from "./SchoolControls";

type Props = {
    initial: StandardPeriod;
    other: StandardPeriod[];
    editing: boolean;
    apply: (next: StandardPeriod | null) => void;
    cancel: () => void;
};

const t = (key: string) => i18n.t("weekPlan." + key);

export default function StandardPeriodForm({ initial, other, editing, apply, cancel }: Props) {
    // A weekly clock has no date. Use a day without a local daylight-saving change.
    const [start, setStart] = useState(() => atTime(new Date(2024, 0, 15), initial.startTime)!);
    const [end, setEnd] = useState(() => atTime(new Date(2024, 0, 15), initial.endTime)!);
    const [days, setDays] = useState(initial.days);
    const names = i18n.t("components.calendar.localeconfig.dayNames") as unknown as string[];
    const period = { startTime: timeKey(start), endTime: timeKey(end), days };
    const error = templateProblem([...other, period]);

    function toggle(value: string) {
        const day = Number(value) as Weekday;
        setDays(current => weekdays.filter(item => item === day ? !current.includes(day) : current.includes(item)));
    }

    return (
        <Section icon="time-outline" title={t(editing ? "edit" : "add")}>
            <Row>
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.startTitle")}
                    value={start} onChange={setStart} />
                <DateField mode="time" label={i18n.t("modal.schedule.create.datetime.endTitle")}
                    value={end} onChange={setEnd} />
            </Row>
            <Note strong>{t("days")}</Note>
            <OptionsList options={weekdays.map(day => ({ title: names[day], value: String(day) }))}
                change={toggle} selected={days.map(String)} />
            {!!error && <Note alert>{t(error)}</Note>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={cancel} />
                <Action label={t("apply")} primary icon="checkmark-outline" disabled={!!error} onPress={() => apply(period)} />
            </Row>
            {editing && <ConfirmAction label={t("remove")} prompt={t("removeHint")}
                danger icon="trash-outline" onPress={() => apply(null)} />}
        </Section>
    );
}

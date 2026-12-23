import { useState } from "react";
import i18n from "@/constants/i18n";
import { Grade, gradeGoal, gradeStats, parseScore } from "@/data/register";
import { formatMark } from "./Results";
import { Field, Note, Section } from "./SchoolControls";

const t = (key: string) => i18n.t("register." + key);
type Props = { grades: Grade[]; maximum: number; initialTarget?: string };

export default function GradeGoal({ grades, maximum, initialTarget = "" }: Props) {
    const [goal, setGoal] = useState(initialTarget);
    const [first, setFirst] = useState("");
    const { average, count } = gradeStats(grades);
    const target = parseScore(goal);
    const planned = first.trim() ? parseScore(first) : undefined;
    const result = target !== null && planned !== null ? gradeGoal(grades, target, maximum, planned) : null;
    const score = (mark: number | null) => mark === null ? t("unreachable") : formatMark(mark) + " / " + formatMark(maximum);

    return (
        <Section title={t("goal")} icon="flag-outline">
            {average !== null && <Note strong>{i18n.t("register.average", { value: score(average * maximum) })}</Note>}
            <Note>{t("weight")}</Note>
            {count < grades.length && <Note>{t("unknownScale")}</Note>}
            <Field label={i18n.t("register.target", { max: formatMark(maximum) })} keyboardType="decimal-pad"
                maxLength={10} value={goal} onChangeText={setGoal} />
            {!!goal.trim() && (
                <>
                    <Field label={t("first")} keyboardType="decimal-pad" maxLength={10} value={first} onChangeText={setFirst} />
                    {result ? (
                        <>
                            <Note strong>{i18n.t("register.single", { value: score(result.single) })}</Note>
                            <Note>{i18n.t("register.pair", { value: score(result.pair) })}</Note>
                            {result.second !== undefined && <Note>{i18n.t("register.second", { value: score(result.second) })}</Note>}
                        </>
                    ) : <Note alert>{i18n.t("register.invalid", { max: formatMark(maximum) })}</Note>}
                </>
            )}
        </Section>
    );
}

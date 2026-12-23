import { useState } from "react";
import i18n from "@/constants/i18n";
import { categories, emptyIdea, Idea, IdeaFields, priorities, statuses } from "@/data/ideas";
import { Action, Field, Note, Row, Section } from "./SchoolControls";
import { Choice, Disclosure } from "./OptionList";

const t = (key: string) => i18n.t("ideas." + key);
export function optionsFor<T extends string>(keys: readonly T[]) {
    return keys.map(value => ({ value, title: t(value === "title" ? "sortTitle" : value) }));
}

type Props = {
    item?: Idea;
    cancel: () => void;
    save: (fields: IdeaFields) => void;
    busy: boolean;
};

export default function IdeaEditor({ item, cancel, save, busy }: Props) {
    const [fields, setFields] = useState<IdeaFields>(item || emptyIdea);
    const completing = fields.status === "implemented";
    const valid = fields.title.trim() && (!completing || (fields.reference.trim() && fields.version.trim()));
    const change = (patch: Partial<IdeaFields>) => setFields(value => ({ ...value, ...patch }));

    return (
        <Section title={item ? i18n.t("commonActions.edit") : t("add")} icon="bulb-outline">
            <Field label={i18n.t("commonActions.title")} value={fields.title} maxLength={160} editable={!busy}
                onChangeText={title => change({ title })} />
            <Field label={i18n.t("commonActions.description")} multiline value={fields.description} maxLength={6000}
                editable={!busy} onChangeText={description => change({ description })} />
            <Choice title={t("category")} value={fields.category} options={optionsFor(categories)}
                change={category => change({ category })} />
            <Choice title={t("priority")} value={fields.priority} options={optionsFor(priorities)}
                change={priority => change({ priority })} />
            <Choice title={t("status")} value={fields.status} options={optionsFor(statuses)}
                change={status => change({ status })} />
            <Disclosure title={t("steps")} initial={!!item?.steps} icon="list-outline">
                <Field label={t("steps")} value={fields.steps} editable={!busy}
                    multiline maxLength={4000} onChangeText={steps => change({ steps })} />
            </Disclosure>
            {completing && <>
                <Note>{t("verified")}</Note>
                <Field label={t("reference")} value={fields.reference} autoCapitalize="none" maxLength={180}
                    editable={!busy} onChangeText={reference => change({ reference })} />
                <Field label={t("version")} value={fields.version} autoCapitalize="none" maxLength={48}
                    editable={!busy} onChangeText={version => change({ version })} />
            </>}
            <Row>
                <Action label={i18n.t("commonActions.cancel")} onPress={cancel} disabled={busy} />
                <Action label={i18n.t("commonActions.save")} icon="checkmark-outline" primary busy={busy}
                    disabled={!valid} onPress={() => save(fields)} />
            </Row>
        </Section>
    );
}

import { Fragment } from "react";
import { View } from "react-native";
import i18n from "@/constants/i18n";
import { Action, Note } from "./SchoolControls";
import { OptionLine } from "./OptionList";

type Period = {
    startTime: string;
    endTime: string;
    items: { title: string }[];
};

type Props = {
    periods: Period[];
    edit?: {
        addItem: (period: Period) => void;
        addPeriod: () => void;
    };
};

function time(period: Period) {
    return period.startTime.slice(0, 5) + " – " + period.endTime.slice(0, 5);
}

export default function Timeline({ periods, edit }: Props) {
    return (
        <View style={{ gap: 12 }}>
            {periods.map((period, index) => {
                const previous = periods[index - 1];
                const title = period.items.map(item => item.title).join(" · ") || i18n.t("components.unloaded.subject.title");
                return (
                    <Fragment key={period.startTime + ":" + index}>
                        {previous && previous.endTime.slice(0, 5) < period.startTime.slice(0, 5) && (
                            <Note>{i18n.t("components.timeline.noitems")} · {previous.endTime.slice(0, 5)} – {period.startTime.slice(0, 5)}</Note>
                        )}
                        {edit ? (
                            <OptionLine icon="create-outline" title={title} detail={time(period)}
                                onPress={() => edit.addItem(period)} />
                        ) : (
                            <View style={{ gap: 4 }}>
                                <Note strong>{title}</Note>
                                <Note>{time(period)}</Note>
                            </View>
                        )}
                    </Fragment>
                );
            })}
            {edit && <Action primary icon="add-circle-outline" label={i18n.t("components.timeline.addPeriod")}
                onPress={edit.addPeriod} />}
        </View>
    );
}

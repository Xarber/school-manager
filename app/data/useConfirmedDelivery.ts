// SPDX-License-Identifier: AGPL-3.0-only
import { useRef } from "react";
import { randomUUID } from "expo-crypto";
import i18n from "@/constants/i18n";
import { ApiError, useOfflineDelivery, useSchoolApi } from "@/utils/useSchoolApi";
import { attendanceSubmission, gradeSubmission } from "./register";
import { calendarPath, replyPath, type Fields } from "./outbox";

type ConfirmedPath = typeof gradeSubmission | typeof attendanceSubmission | typeof calendarPath | typeof replyPath;

export function useConfirmedDelivery(path: ConfirmedPath) {
    const request = useSchoolApi();
    const saveOffline = useOfflineDelivery();
    const retry = useRef({ payload: "", id: "" });

    return async (fields: Fields) => {
        const payload = JSON.stringify(fields);
        if (retry.current.payload !== payload) retry.current = { payload, id: randomUUID() };
        const { id } = retry.current;
        const route = path.slice(5);
        try {
            const reply = await request<{ receipt?: string }>(route, { ...fields, _mutation: id });
            if (reply.receipt !== id) throw new ApiError(i18n.t("accountSync.unconfirmed"), 0);
        } catch (error) {
            await saveOffline(error, route, fields, id);
            return "pending";
        }
        retry.current = { payload: "", id: "" };
        return "published";
    };
}

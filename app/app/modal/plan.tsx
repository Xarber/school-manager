// SPDX-License-Identifier: AGPL-3.0-only
import { Page } from "@/components/SchoolControls";
import PlanDetails from "@/components/PlanDetails";
import i18n from "@/constants/i18n";

export default function Plan() {
    return <Page title={i18n.t("planner.title")}><PlanDetails modal /></Page>;
}

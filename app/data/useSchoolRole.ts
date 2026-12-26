import { useEffect } from "react";
import { useSchoolQuery } from "@/utils/useSchoolQuery";
import { useUserData } from "./UserDataContext";
import { DataManager } from "./datamanager";
import { refreshData } from "./sync";

type RoleStatus = {
    role: "student" | "teacher" | "admin";
    operator?: boolean;
    request?: { status: "pending" | "rejected" | "approved"; createdAt: number } | null;
};

export function useSchoolRole(enabled = true) {
    const current = useSchoolQuery<RoleStatus>("management/teacher", null, enabled);
    const { data } = useUserData();
    const cached = data.userInfo?.role;

    // A reviewer can approve a request from another device. Reload the
    // authoritative profile so the directory and class editor agree. Never
    // write a role into private preferences or promote an existing roster.
    useEffect(() => {
        if (current.data && current.data.role !== cached) refreshData(DataManager.userData.app);
    }, [current.data, cached]);

    return current;
}

// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Href, router, usePathname } from "expo-router";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { ownerScope } from "./outbox";
import type { Destination, TaskDraft } from "./searchActions";

type Review = { owner: string; classid: string; task: TaskDraft; destination: Destination };
type Editor = {
    draft?: Review;
    open: (task: TaskDraft, destination: Destination, classid: string) => void;
};

const SearchDraftContext = createContext<Editor | null>(null);

// Never put a search phrase or worksheet into navigation history. The
// in-memory draft can survive opening a subject editor above its sheet.
export function SearchDraftProvider({ children }: { children: ReactNode }) {
    const [pending, setPending] = useState<Review>();
    const owner = ownerScope(useAccountData().data);
    const classid = useUserData().data.settings.activeClassId || "";
    const path = usePathname();
    const previous = useRef(path);
    const draft = pending?.owner === owner && pending.classid === classid ? pending : undefined;

    useEffect(() => {
        if (!draft || (previous.current.startsWith("/modal/") && !path.startsWith("/modal/"))) {
            setPending(undefined);
        }
        previous.current = path;
    }, [draft, path]);

    const open = (task: TaskDraft, destination: Destination, source: string) => {
        if (classid !== source) return;
        setPending({ owner, classid, task, destination });
        router.push("/modal/review" as Href);
    };

    return <SearchDraftContext.Provider value={{ draft, open }}>{children}</SearchDraftContext.Provider>;
}

export function useSearchDraft() {
    const editor = useContext(SearchDraftContext);
    if (!editor) throw new Error("Missing SearchDraftProvider");
    return editor;
}

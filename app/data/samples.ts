import type { Activity } from "./agenda";
import type { ChatMessage } from "./chat";
import type { WeekSchedule } from "./datamanager";
import type { Schedule } from "./examSeats";
import type { Grade } from "./register";
import { timetableSlots } from "./examSlots";
import { addDays } from "@/utils/schoolDates";

// All sample identifiers are deliberately outside the API's ID formats.
// Never construct a real account, storage provider or API client here.
export const sampleFeatures = ["agenda", "calendar", "booking", "chat", "feed", "grades", "study"] as const;
export type SampleFeature = typeof sampleFeatures[number];

export function samples(t: (key: string) => string) {
    const day = new Date(2027, 3, 12, 8);
    const at = (hours: number, minutes = 0, offset = 0) => {
        const date = addDays(day, offset);
        date.setHours(hours, minutes);
        return date;
    };
    const subjects = ["math", "literature", "physics"].map(label => ({ _id: "sample:" + label, name: t(label) }));
    const group = {
        schedule: [1, 4].map(weekday => ({
            day: weekday as WeekSchedule["day"], addedAt: "", editedAt: 0,
            hours: [{
                subjects: [subjects[2]._id], startTime: weekday === 1 ? "09:00" : "10:00",
                endTime: weekday === 1 ? "10:00" : "11:00",
            }],
        })),
    };
    const rows = [
        ["lesson", 2, "topic", at(9)], ["homework", 0, "exercise", at(11, 30)],
        ["homework", 1, "reading", at(14)], ["exam", 0, "algebra", at(10, 0, 1)],
        ["lesson", 2, "lab", at(10, 0, 3)], ["exam", 2, "topic", at(9, 0, 7)],
        ["homework", 0, "algebra", at(11, 0, 9)], ["lesson", 1, "reading", at(8, 30, 10)],
    ] as const;
    const items: Activity[] = rows.map(([kind, subject, title, date], index) => ({
        id: "sample:item:" + index, kind, title: t(title), description: "", date, completed: false,
        subjectid: subjects[subject]._id, subject: subjects[subject].name,
    }));
    const agenda = { group, subjects, items, loading: false, incomplete: false };
    const schedule: Schedule = {
        _revision: 0, lock: false, exclude: [],
        dates: timetableSlots(group.schedule, subjects[2]._id, addDays(day, 1), addDays(day, 14), [], day.getTime())
            .map((date, index) => ({
                day: date, students: index === 1 ? [1, 1, 1] : index === 2 ? ["sample:self"] : [1], availability: 3,
            })),
    };
    const messages: ChatMessage[] = ["first", "second", "third", "fourth"].map((key, index) => ({
        id: "sample:chat:" + index, revision: 1, username: "group.4b", text: t(key),
        createdAt: at(14, 22 + index * 2).getTime(), mine: index % 2 === 0, canRemove: false,
    }));
    // Keep the chart data and its display metadata together. The sample
    // renderer has no download provider and never opens a real file.
    messages[1].media = [{
        name: "Hz.csv", mimetype: "text/plain", alt: "", size: 30,
        sha256: "ef06e72944966b0c801596d4b35564b28d0f10e4f19e7df176bbeb3f9de0a04a",
    }];
    const posts: ChatMessage[] = ["concert", "library", "garden"].map((key, index) => ({
        id: "sample:post:" + index, revision: 1, username: ["music.club", "book.club", "green.team"][index],
        text: t(key), createdAt: at(14 - index, 10).getTime(), mine: false, canRemove: false,
    }));
    posts[0].event = { title: t("concertTitle"), date: at(17, 0, 3).toISOString(), location: t("courtyard") };
    posts[1].announcement = true;
    const grades: Grade[] = [7.5, 8, 9].map((grade, index) => ({
        _id: "sample:grade:" + index, _revision: 0, user: "sample:self", subject: subjects[2]._id,
        title: t(["topic", "lab", "exercise"][index]), type: index ? "written" : "oral",
        description: "", grade, maximum: 10, addedAt: at(9, 0, -7 * (index + 1)).toISOString(),
    }));
    return { day, agenda, schedule, messages, posts, feedTime: at(14, 24).getTime(), grades };
}

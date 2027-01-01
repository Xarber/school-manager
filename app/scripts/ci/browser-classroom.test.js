// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { createHash, randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { PDFDocument } = require("pdf-lib");
const { lab } = require("./browser-lab");
const { accessibility, saveExample } = require("./browser-quality");
const { directory, mobile, openPage, signIn, assign, readyWorker, button, field, text, chatRow,
    confirm, clickAfterReturn, tab, loseReceipt } = require("./browser-helpers");
const { calendarExport, passkeys, profile, trash, register, management, planner, booking, agenda, examSchedule, examTools, accountSync, library, study, family, commonActions, welcome } = require("../../locales/en.json");

const { searchActions } = require("../../locales/en.json");
const back = page => page.getByRole("link", { name: /back$/ }).click();
const prompt = (template, name) => template.replace("%{name}", name);

test("teachers can recover a subject and class without refetching deleted records", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.teacher);
    const denied = [];
    page.on("response", response => {
        const path = new URL(response.url()).pathname;
        if (path.startsWith("/api/classes/") && path.endsWith("/get") && [403, 404].includes(response.status())) {
            denied.push(path);
        }
    });
    await button(page, "Group 4 Active").click();
    await button(page, "Subjects 1 subject").click();
    await button(page, /^Art Sample/).click();
    await confirm(page, trash.subjects, prompt(trash.itemPrompt, "Art"));
    await text(page, trash.errors.TIMETABLE).waitFor();
    await button(page, "Cancel").click();
    await button(page, "Add subject").click();
    await field(page, "Subject Name").fill("Chemistry");
    await button(page, "Create").click();
    const remove = button(page, trash.subjects + ", Chemistry");
    await remove.click();
    await text(page, prompt(trash.itemPrompt, "Chemistry")).waitFor();
    await button(page, commonActions.cancel).click();
    await button(page, /^Chemistry Sample/).click();
    await button(page, trash.subjects).waitFor();
    await accessibility(page, "Edit subject");
    await button(page, commonActions.cancel).click();
    await remove.click();
    await text(page, prompt(trash.itemPrompt, "Chemistry")).waitFor();
    await button(page, trash.subjects).click();
    await button(page, /^Chemistry Sample/).waitFor({ state: "hidden" });
    await button(page, /^Art Sample/).waitFor();
    assert.equal(await remove.count(), 0);
    await back(page);
    await button(page, trash.deletedItems).click();
    await confirm(page, trash.restore, prompt(trash.restorePrompt, "Chemistry"));
    await text(page, trash.empty).waitFor();
    await button(page, "Subjects 2 subjects").waitFor();
    await confirm(page, trash.classes, prompt(trash.classPrompt, "Group 4"));
    await button(page, "Manage or join classes").click();
    await button(page, trash.deletedClasses).click();
    await confirm(page, trash.restore, prompt(trash.restorePrompt, "Group 4"));
    await text(page, trash.empty).waitFor();
    await button(page, "Group 4 Active").click();
    await button(page, "Subjects 2 subjects").click();
    await button(page, /^Chemistry Sample/).waitFor();
    assert.deepEqual(denied, []);

    const student = await signIn(env, env.group.alice, mobile);
    await tab(student, "Registry");
    await button(student, "Subjects").click();
    await text(student, "Chemistry").waitFor();
    assert.equal(await button(student, /^Delete subject/).count(), 0);
    assert.equal(await button(student, "Add subject").count(), 0);
});

test("the study journal suggests ordinary work in the student's own subject without replacing their draft", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid, subjectid } = env.group;
    const lesson = { classid, subjectid, date: "2027-01-19", time: "09:00" };
    const { data: examid } = await teacher.request("classes/lessons/add", {
        ...lesson, isExam: true, title: "Oral test", description: "Explain the horizon.",
    });
    await teacher.request("classes/lessons/add", {
        ...lesson, title: "Perspective in drawing", description: "Parallel lines meet at the vanishing point.",
    });
    await teacher.request("classes/grades/add", {
        classid, subjectid, userid: alice.member, examid, grade: 4, title: "Perspective", description: "Review line work.",
    });
    const student = await signIn(env, alice, mobile);
    await student.goto(env.site + "/ai/history");
    await button(student, study.review).click();
    await button(student, /^Perspective .*40/).click();
    await button(student, new RegExp("^" + study.open)).click();
    const notes = field(student, study.source);
    assert.match(await notes.inputValue(), /Review line work\.\n\nOral test\nExplain the horizon\./);
    await notes.fill("My diagram");
    await button(student, new RegExp("^" + study.classNotes)).click();
    const add = button(student, study.addNote.replace("%{title}", "Perspective in drawing"));
    await add.waitFor();
    await add.evaluate(element => element.scrollIntoView({ block: "center", behavior: "instant" }));
    await saveExample(student, "study-notes");
    await add.click();
    await add.waitFor({ state: "hidden" });
    assert.equal(await notes.inputValue(), "My diagram\n\nPerspective in drawing\nParallel lines meet at the vanishing point.");
    await button(student, study.generate).click();
    await field(student, study.summary).waitFor();
    await accessibility(student, "Related classroom notes");
});

test("offline attendance requires review if a colleague has already filled a cell", async t => {
    const env = await lab(t, directory);
    const { teacher, classid, alice } = env.group;
    const staff = await signIn(env, teacher);
    await tab(staff, "Registry");
    await button(staff, register.attendance).click();
    await button(staff, register.present).first().waitFor();
    await staff.context().setOffline(true);
    await text(staff, register.blankMarks).waitFor();
    await button(staff, register.present).first().click();
    await button(staff, register.late).last().click();
    await confirm(staff, "Save changes (2)", register.marksPrompt);
    await text(staff, accountSync.waiting).waitFor();
    const date = await staff.evaluate(() => {
        const now = new Date();
        return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    });
    const marks = { [alice.member]: "excused" };
    await teacher.request("classes/attendance/update", { classid, date, marks, _revision: 0 });
    await staff.context().setOffline(false);
    await text(staff, register.conflict).waitFor();
    assert.deepEqual((await teacher.request("classes/attendance/get", { classid, date })).data.marks, marks);
    await confirm(staff, accountSync.cancelSend, accountSync.cancelWarning);
    await button(staff, register.excused).first().waitFor();
    assert.equal(await button(staff, register.excused).first().getAttribute("aria-pressed"), "true");
});

test("grades and attendance are private until the student approves a specific family member", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob } = env.group;
    const staff = await signIn(env, teacher);
    await tab(staff, "Registry");
    await button(staff, "Add grade").click();
    await button(staff, "Sample first @first").click();
    await button(staff, "Choose a subject").click();
    await staff.getByRole("radio", { name: "Art", exact: true }).click();
    await button(staff, "Add grade").click();
    await field(staff, "Assessment title").fill("Drawing");
    const grade = field(staff, "Grade out of 10");
    await grade.fill("11");
    assert.ok(await button(staff, "Publish grade").isDisabled());
    await grade.fill("8");
    await staff.context().setOffline(true);
    await text(staff, accountSync.queueHint).waitFor();
    await confirm(staff, "Publish grade", register.publishPrompt);
    await text(staff, accountSync.waiting).waitFor();
    assert.deepEqual((await alice.request("classes/grades/get", { classid: env.group.classid })).data, []);
    await staff.context().setOffline(false);
    await text(staff, "Drawing · 8 / 10").waitFor();
    await text(staff, accountSync.waiting).waitFor({ state: "hidden" });
    await back(staff);
    await button(staff, register.attendance).click();
    await button(staff, register.present).first().click();
    await button(staff, register.late).last().click();
    await accessibility(staff, "Attendance changes");
    await confirm(staff, "Save changes (2)", register.marksPrompt);
    await text(staff, "Saved").waitFor();

    const student = await signIn(env, alice, mobile);
    await tab(student, "Registry");
    await button(student, /^Grades See/).click();
    await button(student, "Choose a subject").click();
    await student.getByRole("radio", { name: "Art", exact: true }).click();
    await field(student, "Target average out of 10").fill("9");
    await field(student, register.first).fill("9");
    await text(student, "Next grade · 10 / 10").waitFor();
    await text(student, "Two equal grades · 9.5 / 10 each").waitFor();
    await text(student, "Second grade needed · 10 / 10").waitFor();
    await accessibility(student, "Grade goal");
    assert.equal(await button(student, "Edit grade").count(), 0);
    await back(student);
    await button(student, register.attendance).click();
    await student.getByText(/· Present$/).waitFor();
    assert.doesNotMatch(await student.locator("body").innerText(), /second|Late/);

    const other = await signIn(env, bob);
    await tab(other, "Registry");
    await button(other, /^Grades/).click();
    // The previous screen's grade summary can stay mounted while hidden.
    // Wait for the student report before checking its own empty state.
    await other.waitForURL(env.site + "/registry/grades");
    await text(other, register.chooseGoal).waitFor();
    await text(other, register.noGrades).filter({ visible: true }).waitFor();
    assert.doesNotMatch(await other.locator("body").innerText(), /Drawing|first/);
    await back(other);
    await button(other, register.attendance).click();
    await other.getByText(/· Late$/).waitFor();
    assert.doesNotMatch(await other.locator("body").innerText(), /first|Present/);

    const openFamily = async page => {
        await tab(page, "Profile");
        await button(page, /^Family, access/).click();
        await button(page, family.title).click();
    };
    await openFamily(student);
    await openFamily(other);
    await button(student, family.generate).click();
    const invitation = student.getByText(/^[A-F0-9]{24}$/);
    await field(other, family.code).fill(await invitation.innerText());
    await button(other, family.request).click();
    await button(other, family.decline).waitFor();
    assert.equal(await button(other, family.report).count(), 0);

    await button(student, commonActions.refresh).click();
    await button(student, "Group 4").click();
    await confirm(student, family.approve, prompt(family.confirm, "Sample second @second"));
    await button(student, family.revoke).waitFor();
    await button(other, commonActions.refresh).click();
    await button(other, family.report).click();
    await text(other, "Drawing · 8 / 10").waitFor();
    await other.getByText(/· Present$/).waitFor();
    assert.equal(await button(other, "Edit grade").count(), 0);

    await confirm(student, family.revoke, family.stop);
    await text(student, family.empty).waitFor();
    await button(other, commonActions.refresh).first().click();
    await text(other, family.empty).waitFor();
    assert.doesNotMatch(await other.locator("body").innerText(), /Drawing|Present/);
});

test("teacher approval unlocks class creation in the same session and keeps existing membership", async t => {
    const env = await lab(t, directory);
    const applicant = await signIn(env, env.group.alice, mobile, { isMobile: true, hasTouch: true });
    await button(applicant, "Manage or join classes").click();
    await button(applicant, "Join a class").waitFor();
    assert.equal(await button(applicant, "Create a class").count(), 0);
    await back(applicant);
    await button(applicant, /^Family, access/).click();
    await button(applicant, management.access).click();
    const reason = "Test Academy. Art teacher for group 5.";
    await field(applicant, management.reason).fill(reason);
    await button(applicant, management.apply).click();
    await text(applicant, management.pending).waitFor();

    const office = await signIn(env, env.admin);
    await button(office, /^Family, access/).click();
    await button(office, management.adminTitle).click();
    await text(office, reason).waitFor();
    await confirm(office, management.approve, management.approvePrompt);
    await text(office, management.empty).waitFor();
    await button(applicant, commonActions.refresh).click();
    await text(applicant, management.approved).waitFor();
    await back(applicant);
    await button(applicant, "Manage or join classes").click();
    await button(applicant, "Create a class").click();
    await field(applicant, "Class Name").waitFor();
    assert.equal(await applicant.getByRole("heading", { name: "Create a class", exact: true }).count(), 1);
    await field(applicant, "Class Name").fill("Group 5");
    await button(applicant, "Create").click();
    await applicant.getByRole("heading", { name: "Group 5", exact: true }).waitFor();
    await back(applicant);
    await button(applicant, /^Group 4/).waitFor();
    await button(applicant, /^Group 5/).waitFor();
    assert.equal(new URL(applicant.url()).pathname, "/profile/class/all");
    await applicant.goto(env.site + "/modal/class/create");
    await applicant.waitForURL(env.site + "/profile/class/create");
    await field(applicant, "Class Name").waitFor();
    await button(applicant, commonActions.cancel).click();
    await applicant.waitForURL(env.site + "/profile");
    await button(applicant, /^Group 4/).waitFor();
});

test("a notice changed while offline never inherits a student's earlier decision", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid } = env.group;
    const { reply } = require("../../locales/en.json").registry.comunications;
    const root = "classes/comunications/";
    const fields = { classid, title: "Day trip", content: "Friday", requiresConfirmation: true };
    const { data: comunicationid } = await teacher.request(root + "add", fields);
    const original = (await teacher.request(root + "get", { comunicationid })).data;
    const student = await signIn(env, alice, mobile);
    await student.goto(env.site + "/registry/comunications/" + comunicationid);
    await text(student, reply.once).waitFor();
    await student.context().setOffline(true);
    await text(student, reply.offline).waitFor();
    await button(student, reply.choose).click();
    await student.getByRole("radio", { name: reply.accept }).click();
    await button(student, reply.send).click();
    await text(student, accountSync.waiting).waitFor();
    await teacher.request(root + "update", {
        ...fields, comunicationid, content: "Monday", _revision: original._revision,
    });
    await student.context().setOffline(false);
    await text(student, reply.changed).waitFor();
    assert.deepEqual((await teacher.request(root + "get", { comunicationid })).data.responses, []);
    await confirm(student, accountSync.cancelSend, accountSync.cancelWarning);
    await text(student, "Monday").waitFor();
    await button(student, reply.choose).click();
    await student.getByRole("radio", { name: reply.reject }).click();
    await button(student, reply.send).click();
    await text(student, require("../../locales/en.json").registry.comunications.responses.rejected).waitFor();
    const replies = (await teacher.request(root + "get", { comunicationid })).data.responses;
    assert.deepEqual(replies.map(row => row.state), [false]);
});

test("a class post and a private notice reconnect to different readers without leaving the class", async t => {
    const env = await lab(t, directory, { sample: true });
    const { teacher, alice, bob, classid } = env.group;
    const { chat, schoolPost, registry: { comunications: { reply } } } = require("../../locales/en.json");
    const messages = async kind => (await bob.request("chat/messages", { kind, target: classid })).messages;
    const originalChat = await messages("class");
    const { message } = await teacher.request("chat/send", {
        kind: "classFeed", target: classid, id: crypto.randomUUID(), text: "Please bring your art supplies.",
    });
    const { data: comunicationid } = await teacher.request("classes/comunications/add", {
        classid, title: "Attendance slip", content: "Can you join us?", requiresConfirmation: true, confirmationType: "message",
    });
    const responses = async actor => (await actor.request("classes/comunications/get", { comunicationid })).data.responses;

    const page = await signIn(env, alice, mobile, { hasTouch: true, isMobile: true });
    await page.goto(env.site + "/profile/class/all");
    await button(page, /^Group 4/).click();
    const conversation = button(page, profile.class.chat);
    await conversation.waitFor();
    const roster = page.url();
    await conversation.click();
    const notices = button(page, chat.noticesTab);
    const slip = button(page, /^Attendance slip/);
    const answer = field(page, reply.message);
    await notices.click();
    await slip.click();
    await answer.waitFor();
    const room = page.url();
    assert.equal(new URL(room).searchParams.get("classId"), classid);

    // Open the notice online so that its revision is available for the
    // offline reply. Both writes must stay local until the same reconnect.
    const shared = "I have enough markers for everyone.";
    const privateReply = "I'll join after my appointment.";
    await button(page, chat.postsTab).click();
    await button(page, schoolPost.reply + " · @" + teacher.subject).click();
    await field(page, schoolPost.classPlaceholder).fill(shared);
    await page.context().setOffline(true);
    await button(page, schoolPost.post).click();
    await button(page, accountSync.waiting + " · 1").click();
    await text(page, shared).waitFor();
    await notices.click();
    await slip.click();
    await text(page, reply.offline).waitFor();
    await answer.fill(privateReply);
    await button(page, reply.send).click();
    await text(page, accountSync.waiting).waitFor();
    assert.equal((await messages("classFeed")).length, 1);
    assert.deepEqual(await responses(teacher), []);

    const sent = page.waitForResponse(response => response.url() === env.api + "/api/chat/send" &&
        response.request().method() === "POST");
    await page.context().setOffline(false);
    assert.equal((await sent).status(), 200);
    await text(page, accountSync.waiting).waitFor({ state: "hidden" });
    await text(page, privateReply).waitFor();
    assert.deepEqual((await responses(teacher)).map(item => item.message), [privateReply]);
    assert.deepEqual(await responses(bob), []);
    const posts = await messages("classFeed");
    assert.equal(posts.length, 2);
    assert.equal(posts.find(item => item.text === shared).replyTo, message.id);
    assert.deepEqual(await messages("class"), originalChat);

    await button(page, chat.backToNotices).click();
    await text(page, privateReply).waitFor({ state: "hidden" });
    assert.equal(page.url(), room);
    await button(page, commonActions.back).click();
    await conversation.waitFor();
    assert.equal(page.url(), roster);
});

test("a tall keyboard leaves the private answer, cursor and class tabs in view", async t => {
    const env = await lab(t, directory, { sample: true });
    const { teacher, alice, classid } = env.group;
    const { chat, registry: { comunications: { reply } } } = require("../../locales/en.json");
    await teacher.request("classes/comunications/add", {
        classid, title: "Friday visit", content: "Will you come with us?", requiresConfirmation: true, confirmationType: "message",
    });

    const page = await signIn(env, alice, mobile, { hasTouch: true, isMobile: true });
    await page.goto(env.site + "/profile/chat?classId=" + classid);
    const notices = button(page, chat.noticesTab);
    await notices.click();
    await button(page, /^Friday visit/).click();
    const answer = field(page, reply.message);
    const draft = "I'll take the bus.";
    await answer.fill(draft);
    await answer.evaluate(input => input.setSelectionRange(5, 9));

    // The board shrinks after focus. Checking its textarea's height alone
    // misses clipping by the scroll view, which once left just 14 px.
    for (const [width, height, visible] of [[320, 568, 240], [896, 414, 125]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(value => {
            Object.defineProperty(visualViewport, "height", { configurable: true, value });
            visualViewport.dispatchEvent(new Event("resize"));
        }, visible);
        await page.waitForFunction(() => {
            const field = document.activeElement;
            if (!(field instanceof HTMLTextAreaElement)) return false;
            const { x, y, width, height, bottom } = field.getBoundingClientRect();
            const middle = x + width / 2;
            return height >= 44 && bottom <= visualViewport.height &&
                document.elementFromPoint(middle, y + 2) === field &&
                document.elementFromPoint(middle, bottom - 2) === field;
        }, null, { timeout: 5000 });
        const tab = await notices.boundingBox();
        assert.ok(tab && tab.y >= 0 && tab.y + tab.height < visible);
        assert.deepEqual(await answer.evaluate(input => [input.value, input.selectionStart, input.selectionEnd]), [draft, 5, 9]);
        await page.evaluate(() => {
            delete visualViewport.height;
            visualViewport.dispatchEvent(new Event("resize"));
        });
        await button(page, chat.backToNotices).waitFor();
    }
    await button(page, chat.backToNotices).click();
    await button(page, /^Friday visit/).click();
    assert.equal(await answer.inputValue(), draft);
});

test("a class with a lost response survives reload and syncs once with the same ID", async t => {
    const env = await lab(t, directory);
    const { teacher, classid } = env.group;
    const staff = await signIn(env, teacher);
    await button(staff, "Manage or join classes").click();
    await button(staff, "Create a class").click();
    await field(staff, "Class Name").fill("Group 6");

    await loseReceipt(staff, env.api + "/api/classes/add", async () => {
        await button(staff, "Create").click();
        await text(staff, accountSync.queued).waitFor();
    });

    const classes = async () => (await teacher.request("account/get")).data.classes;
    const saved = await classes();
    assert.equal(saved.length, 2);
    const original = saved.find(id => id !== classid);
    assert.ok(original);
    const receipt = staff.waitForResponse(response => response.url() === env.api + "/api/classes/add" &&
        response.request().method() === "POST");
    await staff.goto(env.site + "/profile");
    assert.equal((await (await receipt).json()).data, original);
    await button(staff, /^Group 6/).click();
    await staff.getByRole("heading", { name: "Group 6", exact: true }).waitFor();
    assert.deepEqual(await classes(), saved);
    assert.equal(new URL(staff.url()).pathname, "/profile/class/" + original);
});

test("permanent removal needs an archived class, its name and a final confirmation", async t => {
    const env = await lab(t, directory);
    const office = await signIn(env, env.admin, mobile);
    const erase = management.erase;
    await button(office, /^Family, access/).click();
    await button(office, management.adminTitle).click();
    await button(office, management.classes).click();
    await button(office, management.archive).waitFor();
    assert.equal(await office.getByRole("heading").first().innerText(), management.adminTitle);
    assert.equal(await office.getByRole("heading", { name: management.adminTitle, exact: true }).count(), 1);
    assert.equal(await button(office, erase.review).count(), 0);
    await confirm(office, management.archive, management.archivePrompt);
    await button(office, erase.review).click();
    const name = field(office, erase.type.replace("%{name}", "Group 4"));
    await name.fill("Group 5");
    assert.ok(await button(office, erase.confirm).isDisabled());
    await name.fill("Group 4");
    await accessibility(office, "Review permanent removal");
    assert.equal(await button(office, management.restore).count(), 0);
    await button(office, erase.confirm).click();
    await text(office, erase.prompt).waitFor();
    await saveExample(office, "archive-confirmation");
    const cancel = button(office, commonActions.cancel);
    assert.equal(await cancel.count(), 1);
    await cancel.click();
    assert.equal(await name.inputValue(), "Group 4");
    await cancel.click();
    await button(office, management.restore).waitFor();
    await button(office, erase.review).click();
    assert.equal(await name.inputValue(), "");
    await name.fill("Group 4");
    await confirm(office, erase.confirm, erase.prompt);
    await text(office, management.empty).waitFor();

    // The role and the directory have independent refresh controls. Make
    // sure the class is absent on a second read, even after a fresh load.
    const refreshed = office.waitForResponse(response => response.url() === env.api + "/api/management/directory"
        && response.request().method() === "POST" && response.request().postDataJSON().kind === "classes");
    await button(office, management.refreshList).click();
    const response = await refreshed;
    assert.equal(response.status(), 200);
    assert.deepEqual((await response.json()).data, []);
    await text(office, management.empty).waitFor();
    assert.equal(await button(office, management.restore).count(), 0);
});

test("archiving a school keeps members until an administrator confirms permanent removal", async t => {
    const env = await lab(t, directory, { sample: true });
    const { alice, teacher, classid } = env.group;
    const office = await signIn(env, env.admin, mobile);
    const erase = management.erase;
    const school = async () => (await alice.request("schools", null)).schools.find(item => item.id === env.schoolId);
    const original = await school();
    assert.ok(original.joined);

    await button(office, /^Family, access/).click();
    await button(office, management.adminTitle).click();
    // Profile also has a Schools row while the new screen slides in.
    await text(office, management.chooseList).waitFor();
    await button(office, management.schools).click();
    await button(office, management.archive).waitFor();
    assert.equal(await button(office, erase.review).count(), 0);
    await confirm(office, management.archive, management.archivePrompt);
    await button(office, erase.review).waitFor();
    assert.equal(await school(), undefined);
    await confirm(office, management.restore, management.restorePrompt);
    await button(office, management.archive).waitFor();
    assert.deepEqual(await school(), original);

    await confirm(office, management.archive, management.archivePrompt);
    await button(office, erase.review).click();
    await text(office, erase.schools).waitFor();
    await field(office, prompt(erase.type, original.name)).fill(original.name);
    await accessibility(office, "Review permanent school removal");
    await confirm(office, erase.confirm, erase.prompt);
    await text(office, management.empty).waitFor();

    assert.equal(await school(), undefined);
    await env.admin.request("schools/create", { name: original.name, domain: original.domain }, 409);
    assert.equal((await teacher.request("classes/get", { classid })).success, true);
});

test("an administrator must confirm an appearance assignment and cannot lock a second user", async t => {
    const env = await lab(t, directory);
    const office = await signIn(env, env.admin);
    await button(office, /^Family, access/).click();
    await button(office, management.adminTitle).click();
    await button(office, management.accounts).click();
    const theme = management.theme;
    const choose = async name => {
        await field(office, management.filter).fill(name);
        await button(office, "Search").click();
        await office.getByRole("heading", { name, exact: true }).waitFor();
        await button(office, theme.title + " " + theme.none).click();
        await confirm(office, theme.rainbow, prompt(theme.rainbowPrompt, name));
    };
    await choose("first");
    await button(office, theme.title + " " + theme.rainbow).waitFor();
    await choose("second");
    await text(office, theme.taken).waitFor();
    assert.equal((await env.group.bob.request("account/get")).data.themeGrant, null);
    await accessibility(office, "Administration");
});

test("a private edit survives disconnect, conflict review and remote device sign-out", async t => {
    const env = await lab(t, directory);
    const { alice } = env.group;
    // The issuer's dialog follows the dark OS even when the planner has a light appearance.
    await assign(env, alice, "rainbow");
    const one = await signIn(env, alice, mobile, { isMobile: true, hasTouch: true, colorScheme: "dark" });
    await readyWorker(one);
    await tab(one, "Registry");
    await button(one, /^My planner /).click();
    // Both Registry and My planner have a Homework button. Wait until
    // the private editor choices have actually replaced the Registry.
    await one.getByRole("heading", { name: planner.create, exact: true }).waitFor();
    await one.context().setOffline(true);
    await button(one, "Homework").click();
    await field(one, "Title").fill("Linear perspective");
    await button(one, "Choose a subject").click();
    await one.getByRole("radio", { name: "Art", exact: true }).click();
    await button(one, "Save").click();
    await text(one, planner.pending).waitFor();
    await one.reload();
    await text(one, "Linear perspective").waitFor();
    await text(one, planner.pending).waitFor();
    const update = (page, status) => page.waitForResponse(response =>
        response.url() === env.api + "/api/personal/update" && response.status() === status);
    const resumed = update(one, 200);
    await one.context().setOffline(false);
    await resumed;
    await text(one, planner.pending).waitFor({ state: "hidden" });
    await button(one, /^Linear perspective .*Homework/).click();
    await field(one, "Title").waitFor();

    const two = await signIn(env, alice);
    await tab(two, "Registry");
    await button(two, /^My planner /).click();
    await text(two, "Linear perspective").waitFor();
    await button(two, /^Linear perspective .*Homework/).click();
    await field(two, "Title").fill("Desk copy");
    const saved = update(two, 200);
    await button(two, "Save").click();
    await saved;
    await field(one, "Title").fill("Phone copy");
    const rejected = update(one, 409);
    await button(one, "Save").click();
    await rejected;
    await text(one, planner.review).waitFor();
    await tab(one, "Profile");
    await button(one, "Settings").click();
    await button(one, /^Manage account/).click();
    await button(one, accountSync.review).click();
    await one.getByText(/^Desk copy ·/).waitFor();
    await one.getByText(/^Phone copy ·/).waitFor();
    await accessibility(one, "Account conflict comparison");
    await confirm(one, accountSync.localChoice, accountSync.replace);
    await text(one, accountSync.inSync).waitFor();
    await two.reload();
    await text(two, "Phone copy").waitFor();
    await button(one, accountSync.devices).click();
    await confirm(one, accountSync.revoke, accountSync.revokeConfirm);
    await button(one, accountSync.revoke).waitFor({ state: "hidden" });
    await two.reload();
    await text(two, "Session expired").waitFor();
    assert.doesNotMatch(await two.locator("body").innerText(), /Phone copy|Desk copy/);
});

async function download(page, label) {
    const [item] = await Promise.all([page.waitForEvent("download"), button(page, label).click()]);
    assert.equal(await item.failure(), null);
    return readFile(await item.path());
}

test("a class PDF downloads intact and supports saved summaries and printable exercises", async t => {
    const env = await lab(t, directory);
    const blank = await env.browser.newPage();
    await blank.setContent("<p>Light rays meet at the vanishing point. Parallel lines in the real world appear to converge on a horizon line.</p>"
        + "<p>Perspective drawing can show depth on a flat sheet of paper.</p>");
    const source = await blank.pdf();
    await blank.close();
    const staff = await signIn(env, env.group.teacher);
    await tab(staff, "Registry");
    await button(staff, "Resources").click();
    await button(staff, library.add).click();
    await button(staff, library.file).click();
    const [chooser] = await Promise.all([staff.waitForEvent("filechooser"), button(staff, library.choose).click()]);
    await chooser.setFiles({ name: "perspective.pdf", mimeType: "application/pdf", buffer: source });
    await button(staff, "perspective.pdf").waitFor();
    await field(staff, "Title").fill("Vanishing points");
    const upload = env.api + "/api/resources/file";
    await loseReceipt(staff, upload, async () => {
        await button(staff, "Publish").click();
        await button(staff, new RegExp("^" + accountSync.pending)).click();
        await text(staff, "perspective.pdf").waitFor();
    });
    const listed = async () => (await env.group.teacher.request("resources/list", { classid: env.group.classid })).resources;
    const [saved] = await listed();
    const retry = staff.waitForResponse(response => response.url() === upload && response.request().method() === "POST");
    await staff.reload();
    assert.equal((await (await retry).json()).id, saved.id);
    await button(staff, new RegExp("^" + accountSync.pending)).waitFor({ state: "hidden" });
    assert.equal((await listed()).filter(item => item.name === "perspective.pdf").length, 1);
    const item = page => button(page, /^Vanishing points /);
    await item(staff).waitFor();

    const student = await signIn(env, env.group.alice, mobile);
    await tab(student, "Registry");
    await button(student, "Resources").click();
    await item(student).click();
    assert.equal(await button(student, "Remove").count(), 0);
    assert.ok(source.equals(await download(student, library.download)));
    await button(student, study.fromPdf).click();
    const notes = await field(student, study.source).inputValue();
    assert.match(notes, /a flat sheet of paper/);
    await button(student, study.generate).click();
    const summary = await field(student, study.summary).inputValue();
    assert.match(summary, /Light rays/);
    const longSummary = Array(16).fill(summary).join("\n\n");
    assert.ok(longSummary.length > 1200 && longSummary.length < 20_000);
    await field(student, study.summary).fill(longSummary);
    await button(student, study.save).click();
    await button(student, study.saved).waitFor();
    assert.equal(await student.getByTestId("study-reading").count(), 0);
    await button(student, study.summary).click();
    assert.equal(await student.getByTestId("study-reading").textContent(), longSummary);
    await button(student, study.summary).click();
    await button(student, /^Activity /).click();
    await student.getByRole("radio", { name: study.exercise }).click();
    await button(student, study.generate).click();
    const sheet = await field(student, study.exercise).inputValue();
    assert.match(sheet, /1\..*2\..*3\./s);
    await accessibility(student, "Worksheet preview");
    const pdf = await PDFDocument.load(await download(student, study.download));
    assert.equal(pdf.getTitle(), "Vanishing points");
    assert.ok(pdf.getPageCount() > 0);
    await button(student, study.save).click();
    await button(student, study.saved).waitFor();
    const reading = student.getByTestId("study-reading");
    await reading.waitFor();
    assert.equal(await reading.textContent(), sheet);
    assert.ok(await reading.evaluate(node => node.scrollHeight <= node.clientHeight + 1));
    await button(student, searchActions.worksheet).click();
    await button(student, /^Review for my planner /).click();
    await student.waitForURL(env.site + "/modal/review");
    assert.equal(await field(student, planner.notes).inputValue(), sheet);
    await button(student, commonActions.cancel).click();
    await student.getByTestId("study-reading").waitFor();
    await item(staff).click();
    await confirm(staff, "Remove", library.remove);
    await text(staff, library.empty).waitFor();
    await button(student, "Refresh").click();
    await text(student, library.empty).waitFor();
});

async function verifyOldMail(env, source, page) {
    const { migration, auth } = welcome.account;
    await page.goto(env.site + "/welcome/account/login");
    await button(page, migration.entry).click();
    await field(page, auth.input.email.title).fill(source.email);
    await button(page, migration.send).click();
    await field(page, auth.input.otp.title).waitFor();
    assert.equal(env.mailbox.length, 1);
    const code = env.mailbox[0].text.match(/\b\d{6}\b/);
    assert.ok(code);
    await field(page, auth.input.otp.title).fill(code[0]);
    await button(page, commonActions.next).click();
    await text(page, migration.linkTitle).waitFor();
}

async function linkAndCheckLesson(env, source, page) {
    const release = Promise.withResolvers();
    await page.route(env.api + "/api/account/xcenter/pickup", async route => {
        await release.promise;
        await route.continue().catch(() => {});
    }, { times: 1 });
    await button(page, "Continue with X-Center ID").click();
    try {
        await button(page, "Allow").click();
        await text(page, accountSync.transferring).waitFor();
        assert.equal(await button(page, "Continue with X-Center ID").count(), 0);
        assert.equal(await button(page, welcome.account.migration.entry).count(), 0);
    } finally {
        release.resolve();
    }
    await page.waitForURL(env.site + "/welcome/account/loggedin");
    await button(page, commonActions.next).click();
    await page.waitForURL(env.site + "/profile");
    await text(page, "New Identity").waitFor();
    await text(page, "@learner").waitFor();
    await button(page, "Group 3 Active").waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /Previous Name|Session expired/);
    await button(page, "Settings").click();
    await button(page, /Manage account & data/).click();
    const sheet = page.getByRole("dialog");
    await text(sheet, "New Identity").first().waitFor();
    await text(sheet, "@learner").first().waitFor();
    // Migration grants access to the profile, never to administrative totals.
    await text(sheet, source.email).first().waitFor();
    assert.equal(await sheet.getByText("512 KB of 10 MB").count(), 0);
    await page.goto(env.site + "/registry/lessons/" + source.lessonid);
    await text(page, "Circles").waitFor();
    await text(page, "Mathematics").first().waitFor();
}

test("legacy mail verification links to X-Center ID without changing the existing lesson URL", async t => {
    const env = await lab(t, directory, { consent: true });
    const source = await env.legacy({ shared: true });
    const page = await openPage(env.browser);
    // A cold health endpoint must not hide a reachable mail verification API.
    await page.route(env.api + "/", route => route.fulfill({ status: 503 }));
    await verifyOldMail(env, source, page);
    await page.unroute(env.api + "/");
    await page.reload();
    await text(page, welcome.account.migration.linkTitle).waitFor();
    await linkAndCheckLesson(env, source, page);
});

test("the direct logout route can be cancelled by keyboard before signing out by pointer", async t => {
    const env = await lab(t, directory, { consent: true });
    const source = await env.legacy();
    const page = await openPage(env.browser, mobile);
    await verifyOldMail(env, source, page);
    await page.goto(env.site + "/welcome/account/logout");
    const logout = button(page, welcome.account.logout.continue);
    await logout.press("Enter");
    await text(page, welcome.account.logout.description).waitFor();
    await button(page, commonActions.cancel).press("Enter");
    await text(page, welcome.account.logout.description).waitFor({ state: "hidden" });
    await confirm(page, welcome.account.logout.continue, welcome.account.logout.description);
    await page.waitForURL(env.site + "/profile");
});

async function checkNativePasskey(t, env, source, page, cdp) {
    // A native client has its own HTTP session. The browser only sees
    // short-lived codes and must keep its currently signed-in account.
    const server = env.handler.listen(0, "127.0.0.1");
    t.after(() => server.close());
    await once(server, "listening");
    async function exchange(step, body, status = 200) {
        const response = await fetch("http://127.0.0.1:" + server.address().port + "/api/passkeys/exchange/" + step, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "login", ...body }),
        });
        assert.equal(response.status, status);
        return response.json();
    }
    const codeVerifier = randomBytes(32).toString("hex");
    const codeChallenge = createHash("sha256").update(codeVerifier).digest("hex");
    const callbackUrl = "schoolmanager://passkeys/login";
    const start = await exchange("start", { callbackUrl, codeChallenge });
    assert.equal(new URL(start.browserUrl).origin, env.site);
    await page.goto(start.browserUrl);
    // Check the navigation requested by the page without logging the return URL.
    await cdp.send("Page.enable");
    const callbacks = [];
    cdp.on("Page.frameRequestedNavigation", ({ url }) => {
        if (url.startsWith("schoolmanager:")) callbacks.push(url);
    });
    const handoff = page.waitForResponse(response => response.url().endsWith("/api/passkeys/update") &&
        response.request().method() === "POST" && response.request().postDataJSON()?.mode === "verify");
    await button(page, passkeys.login.continue).click();
    const response = await handoff;
    assert.equal(response.status(), 200);
    const result = await response.json();
    assert.equal(result.callbackUrl, callbackUrl);
    assert.ok(!result.token && !result.email && result.exchangeCode);
    // The response can arrive while the user is still on the key prompt.
    await text(page, passkeys.returnToApp).waitFor();
    assert.equal(callbacks.length, 1);
    assert.ok(callbacks[0] === callbackUrl + "?exchangeCode=" + result.exchangeCode, "Wrong app return");
    const receipt = { codeVerifier, exchangeCode: new URL(callbacks[0]).searchParams.get("exchangeCode") };
    const separate = await exchange("complete", receipt);
    assert.ok(separate.success && separate.token && separate.email === source.email);
    await exchange("complete", receipt, 400);
}

test("legacy passkey registration, rename, browser login and linking keep the same class", async t => {
    const env = await lab(t, directory, { consent: true });
    const source = await env.legacy();
    const context = await env.browser.newContext({
        viewport: mobile, reducedMotion: "reduce", timezoneId: "Europe/Rome", locale: "en-GB",
    });
    context.setDefaultTimeout(10000);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
        protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true,
        isUserVerified: true, automaticPresenceSimulation: true,
    } });

    await verifyOldMail(env, source, page);
    await page.goto(env.site + "/profile/settings/security");
    await button(page, profile.settings.security.passkeys.add.button).click();
    await button(page, passkeys.add.continue).click();
    const name = field(page, passkeys.add.name.label);
    await name.waitFor();
    await accessibility(page, "Name an old account key");
    assert.equal(await name.getAttribute("placeholder"), "Lab security key");
    await name.fill("Office USB key");
    await button(page, commonActions.save).click();
    await button(page, "Office USB key").click();
    await accessibility(page, "Review old account keys");
    const edit = field(page, profile.settings.security.passkeys.rename.placeholder);
    await edit.fill("Backup key");
    await button(page, profile.settings.security.passkeys.actions.save).click();
    await button(page, "Backup key").waitFor();

    await page.getByRole("button", { name: /\(this device\)$/ }).click();
    await button(page, profile.settings.security.sessions.revoke.confirm).click();
    await page.waitForURL(env.site + "/welcome/account/logout");
    await confirm(page, welcome.account.logout.continue, welcome.account.logout.description);
    await page.waitForURL(env.site + "/profile");
    await page.goto(env.site + "/welcome/account/login");
    await button(page, welcome.account.migration.entry).click();
    await button(page, welcome.account.auth.passkey).click();
    await text(page, passkeys.login.title).waitFor();
    await accessibility(page, "Verify an old account");
    await button(page, passkeys.login.continue).click();
    await text(page, welcome.account.migration.linkTitle).waitFor();

    // An unrelated tab needs its own proof, even with a shared cookie jar.
    const unrelated = await context.newPage();
    await unrelated.goto(env.site + "/welcome/account/link");
    await field(unrelated, welcome.account.auth.input.email.title).waitFor();
    assert.equal(await text(unrelated, welcome.account.migration.linkTitle).count(), 0);
    await unrelated.close();

    // Chrome keeps the test authenticator on its original tab. Reserve it
    // for the temporary system browser and open Settings from the signed-in
    // page so the browser carries the session without the test reading it.
    await page.bringToFront();
    const opened = context.waitForEvent("page");
    await page.evaluate(() => { window.open("/profile/settings/security", "_blank"); });
    const settings = await opened;
    await button(settings, "Backup key").waitFor();
    await page.bringToFront();
    await checkNativePasskey(t, env, source, page, cdp);
    await page.close();

    await settings.bringToFront();
    await settings.reload();
    await clickAfterReturn(settings, "Backup key");
    await field(settings, profile.settings.security.passkeys.rename.placeholder).waitFor();
    await settings.goto(env.site + "/welcome/account/link");
    await text(settings, welcome.account.migration.linkTitle).waitFor();
    await linkAndCheckLesson(env, source, settings);
});

test("priority homework and lessons require a current grant even on a previously open tab", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob } = env.group;
    const staff = await signIn(env, teacher, mobile);
    const topic = "Stipple marks";
    const task = "Private drawing";
    await tab(staff, "Home");
    for (const [action, title] of [["Add lesson", topic], ["Add homework", task]]) {
        await button(staff, agenda.addWork).click();
        await button(staff, action).click();
        await field(staff, "Title").fill(title);
        await button(staff, /^Assign to/).click();
        await staff.getByRole("radio", { name: booking.priorityOnly }).click();
        await button(staff, "Create").click();
        await staff.waitForURL(env.site + "/home");
        await button(staff, agenda.addWork).waitFor();
    }
    await tab(staff, "Registry");
    await staff.waitForURL(env.site + "/registry");
    await staff.getByRole("heading", { name: "Group 4" }).waitFor();
    // On the eve of an Art period, the mounted Home tab also lists
    // tomorrow's work. Open the unique accessible row in Registry.
    const assignment = title => staff.getByRole("button").filter({ has: text(staff, title) });
    await button(staff, "Lessons and exams").click();
    await staff.waitForURL(env.site + "/registry/lessons/all");
    await assignment(topic).click();
    await button(staff, "Edit").waitFor();
    const lesson = staff.url();
    await back(staff);
    await back(staff);
    await button(staff, "Homework").click();
    await staff.waitForURL(env.site + "/registry/homework");
    await assignment(task).click();
    await button(staff, "Edit").waitFor();
    const homework = staff.url();

    const current = await signIn(env, alice, { width: 320, height: 590 }, { hasTouch: true, isMobile: true });
    await current.goto(homework);
    await button(current, "Mark complete").click();
    await button(current, "Mark incomplete").waitFor();
    await current.goto(lesson);
    await text(current, topic).first().waitFor();
    await tab(current, "Search");

    const other = await signIn(env, bob);
    await other.goto(homework);
    await text(other, agenda.missing).waitFor();
    await other.goto(lesson);
    await text(other, examSchedule.lessonUnavailable).waitFor();
    await tab(other, "Search");
    await field(other, study.search).fill(topic);
    assert.equal(await text(other, topic).count(), 0);

    await tab(staff, "Profile");
    await button(staff, "Group 4 Active").click();
    await button(staff, booking.priority).click();
    const first = staff.getByRole("checkbox", { name: "Sample first @first" });
    assert.equal(await first.getAttribute("aria-checked"), "true");
    await first.click();
    await button(staff, "Save").click();
    await button(staff, "Save").waitFor({ state: "hidden" });
    await tab(current, "Registry");
    await text(current, examSchedule.lessonUnavailable).waitFor();
    assert.equal(await text(current, topic).count(), 0);
    await current.goto(homework);
    await text(current, agenda.missing).waitFor();
    const cached = await current.evaluate(() => JSON.stringify(localStorage));
    for (const title of [topic, task]) assert.ok(!cached.includes(title));
});

test("offline seat requests stay provisional and respect the last seat on reconnect", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob, classid, subjectid } = env.group;
    const date = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    const day = date + "T09:00:00.000Z";
    const { data: lessonid } = await teacher.request("classes/lessons/add", {
        classid, subjectid, title: "Geometry", date, time: "09:00", isExam: true, isScheduled: true,
        booking: { dates: [{ day, students: [], availability: 1 }], lock: false, exclude: [] },
    });
    const page = await signIn(env, alice, mobile);
    await page.goto(env.site + "/registry/lessons/" + lessonid);
    const slot = page.getByRole("radio", { name: /Seats taken · 0 \/ 1/ });
    await slot.waitFor();
    await page.context().setOffline(true);
    await text(page, examSchedule.offline).waitFor();
    await slot.click();
    await button(page, examSchedule.request).click();
    await text(page, examSchedule.pending).waitFor();
    assert.equal(await text(page, agenda.incomplete).count(), 0);
    assert.equal(await button(page, commonActions.refresh).count(), 0);
    await saveExample(page, "booking-request");
    assert.ok(!(await page.locator("body").innerText()).includes(examSchedule.booked));
    await bob.request("classes/scheduled/update", { lessonid, day });
    await page.context().setOffline(false);
    await text(page, examSchedule.conflict).waitFor();
    const actual = await teacher.request("classes/scheduled/get", { lessonid });
    assert.deepEqual(actual.data.dates[0].students, [bob.member]);
    await confirm(page, accountSync.cancelSend, accountSync.cancelWarning);
    await text(page, examSchedule.full).first().waitFor();
});

async function oralExam(env) {
    const { teacher, classid, subjectid } = env.group;
    const dates = [9, 12].map(offset => {
        const date = new Date(Date.now() + offset * 86400_000);
        date.setUTCHours(10, 0, 0, 0);
        return { day: date.toISOString(), availability: 1, students: [] };
    });
    const title = "Renaissance";
    const { data: lessonid } = await teacher.request("classes/lessons/add", {
        classid, subjectid, title, isExam: true, isScheduled: true,
        date: dates[0].day.slice(0, 10), time: "10:00", booking: { dates, lock: false, exclude: [] },
    });
    const staff = await signIn(env, teacher);
    await staff.goto(env.site + "/registry/lessons/" + lessonid);
    await button(staff, booking.manage).click();
    await button(staff, examTools.title).click();
    const get = async () => (await teacher.request("classes/scheduled/get", { lessonid })).data;
    const review = async (label, question) => {
        const receipt = staff.waitForResponse(response => response.url().endsWith("/classes/scheduled/add")
            && response.request().method() === "POST");
        await confirm(staff, label, question);
        const response = await receipt;
        assert.equal(response.status(), 200);
        await button(staff, examTools.fill).waitFor();
        return get();
    };
    return { staff, lessonid, title, dates, get, review };
}

async function verifyBookedCalendar(env, student, title, slot) {
    // These are school mornings in Rome, so the UTC and school dates
    // agree. The file should keep that instant even across DST changes.
    const date = slot.day.slice(0, 10);
    await student.goto(env.site + "/calendar?day=" + date);
    await text(student, title).first().waitFor();
    await button(student, calendarExport.download).click();
    const entry = button(student, new RegExp("^" + title + " 08:00 – 09:00$"));
    const [download] = await Promise.all([student.waitForEvent("download"), entry.click()]);
    assert.equal(download.suggestedFilename(), "School-Manager-" + date + ".ics");
    const result = await readFile(await download.path(), "utf8");
    const lines = result.replace(/\r\n /g, "").split("\r\n");
    const stamp = time => new Date(time).toISOString().replaceAll(/[-:]/g, "").replace(".000Z", "Z");
    assert.ok(lines.includes("DTSTART:" + stamp(slot.day)));
    assert.ok(lines.includes("DTEND:" + stamp(Date.parse(slot.day) + 3600000)));
    assert.ok(lines.includes("CLASS:PRIVATE") && lines.includes("SUMMARY:" + title));
    assert.equal(lines.filter(line => line === "BEGIN:VEVENT").length, 1);
    assert.doesNotMatch(result, /@first|@second|Sample |priority/i);
    assert.ok(!result.includes(env.group.alice.member) && !result.includes(env.group.bob.member));
}

test("teachers preview, swap, move and clear full seats while students can filter their own bookings", async t => {
    const env = await lab(t, directory);
    const { staff, title, dates, get, review } = await oralExam(env);
    const { alice, bob } = env.group;
    const radio = name => staff.getByRole("radio", { name });
    await button(staff, examTools.fill).click();
    await button(staff, examTools.draw).click();
    await button(staff, examTools.confirmDraw).click();
    await text(staff, examTools.drawPrompt).waitFor();
    await button(staff, examTools.again).click();
    await text(staff, examTools.drawPrompt).waitFor({ state: "hidden" });
    assert.deepEqual((await get()).dates, dates);
    const filled = await review(examTools.confirmDraw, examTools.drawPrompt);
    const seats = filled.dates.flatMap(slot => slot.students);
    assert.deepEqual(new Set(seats), new Set([alice.member, bob.member]));
    await button(staff, examTools.swap).click();
    await button(staff, examTools.first).click();
    await radio(/^Sample first/).click();
    await button(staff, examTools.second).click();
    await radio(/^Sample second/).click();
    const swapped = await review(examTools.swap, /^Exchange the booked times of/);
    assert.deepEqual(swapped.dates.flatMap(slot => slot.students), seats.reverse());

    // Preview the exact clipboard text without modifying the host clipboard.
    await button(staff, examTools.report).click();
    await button(staff, examTools.preview).click();
    const report = staff.getByText(/^Renaissance\s+[\s\S]*1 \/ 1/).last();
    await report.waitFor();
    assert.doesNotMatch(await report.textContent(), /Sample/);
    await staff.getByRole("checkbox", { name: examTools.names }).click();
    await text(staff, examTools.private).waitFor();
    const names = await report.textContent();
    assert.match(names, /Sample first/);
    assert.match(names, /Sample second/);
    assert.doesNotMatch(names, /@|priority/i);
    assert.ok(!names.includes(alice.member) && !names.includes(bob.member));
    await accessibility(staff, "Private booking list");
    await button(staff, examTools.return).click();

    await button(staff, examTools.reschedule).click();
    await button(staff, examTools.which).click();
    await radio(/./).first().click();
    await button(staff, examTools.suggestions).click();
    await radio(/./).first().click();
    const moved = await review(examTools.reschedule, /^Move .* to /);
    const updated = moved.dates.find(slot => !dates.some(original => original.day === slot.day));
    assert.deepEqual(updated.students, swapped.dates[0].students);
    assert.match(new Date(updated.day).toLocaleString("en-GB", {
        timeZone: "Europe/Rome", weekday: "short", hour: "2-digit", minute: "2-digit",
    }), /^(Tue|Thu).*08:00/);

    const student = await signIn(env, alice, mobile);
    await tab(student, "Registry");
    await button(student, "Lessons and exams").click();
    await text(student, "Art history").first().waitFor();
    await button(student, agenda.filters).click();
    await button(student, /^Activity/).click();
    await student.getByRole("radio", { name: examTools.mine }).click();
    await text(student, title).first().waitFor();
    await text(student, "Art history").first().waitFor({ state: "hidden" });
    await text(student, title).first().click();
    await button(student, "Edit").waitFor({ state: "hidden" });
    await text(student, examSchedule.title).first().waitFor();
    assert.equal(await button(student, booking.manage).count(), 0);
    assert.doesNotMatch(await student.locator("body").innerText(), /Sample second|@second/);

    const recipient = updated.students[0] === alice.member ? student : await signIn(env, bob, mobile);
    await verifyBookedCalendar(env, recipient, title, updated);
    await button(staff, examTools.clear).click();
    await button(staff, examTools.which).click();
    await radio(examTools.all).click();
    const cleared = await review(examTools.clear, examTools.clearPrompt.replace("%{count}", "2"));
    assert.deepEqual(cleared.dates.map(slot => slot.students), [[], []]);

    // The period still belongs to Art. A released seat must no longer
    // be presented as a confirmed event on the student's calendar.
    await recipient.reload();
    await button(recipient, calendarExport.download).click();
    await button(recipient, /^Art 08:00 – 09:00$/).waitFor();
    assert.equal(await button(recipient, /^Renaissance 08:00/).count(), 0);
});

test("a stale teacher draw leaves a student's recent booking intact", async t => {
    const env = await lab(t, directory);
    const { staff, lessonid, dates, get } = await oralExam(env);
    const { alice } = env.group;
    await button(staff, examTools.fill).click();
    await button(staff, examTools.draw).click();
    await button(staff, examTools.confirmDraw).waitFor();
    await alice.request("classes/scheduled/update", { lessonid, day: dates[0].day });
    await confirm(staff, examTools.confirmDraw, examTools.drawPrompt);
    await text(staff, examSchedule.conflict).waitFor();
    assert.deepEqual((await get()).dates.map(slot => slot.students), [[alice.member], []]);
});

test("overdue homework appears once on Home and stays in the full calendar day", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid, subjectid } = env.group;
    const page = await signIn(env, alice, mobile);
    const title = "Sketch a still life";
    const [dueDate, day] = await page.evaluate(() => {
        const date = new Date();
        date.setHours(0, 0, 0, 0);
        return [date.toISOString(), date.toLocaleDateString("sv-SE")];
    });
    await teacher.request("classes/homework/add", { classid, subjectid, title, dueDate });
    await page.goto(env.site + "/home");
    const rows = page.getByRole("button").filter({ has: text(page, title) });
    await rows.first().waitFor();
    await page.getByText(new RegExp("^" + agenda.missed + " · ")).first().waitFor();
    assert.equal(await rows.count(), 1);
    await accessibility(page, "Agenda with overdue work");
    const header = page.getByRole("button", { name: new RegExp("^" + agenda.today + " .*" + agenda.viewDay + "$") });
    await header.click();
    await page.waitForURL(url => url.pathname === "/calendar" && url.searchParams.get("day") === day);
    const selected = page.getByRole("grid").locator('td[aria-selected="true"]');
    assert.equal(await selected.locator("time").getAttribute("datetime"), day);
    await rows.first().waitFor();
    assert.equal(await rows.count(), 1);
});

test("the class directory, Registry and homework load only their visible lists", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.alice);
    const reads = new Set();
    page.on("request", request => {
        const path = new URL(request.url()).pathname;
        if (request.method() !== "POST") return;
        const list = path.match(/^\/api\/classes\/(subjects|lessons|scheduled|comunications|homework)\/get$/);
        if (list) reads.add(list[1]);
        if (path === "/api/personal/list") reads.add("personal");
    });

    await page.reload();
    await button(page, "Group 4 Active").waitFor();
    assert.deepEqual([...reads], []);
    await tab(page, "Registry");
    await page.getByRole("heading", { name: "Group 4" }).waitFor();
    await button(page, "Homework").click();
    await text(page, "Colour theory").first().waitFor();
    assert.deepEqual([...reads].sort(), ["homework", "subjects"]);
    await back(page);
    await button(page, "Lessons and exams").click();
    await text(page, "Art history").first().waitFor();
    assert.deepEqual([...reads].sort(), ["homework", "lessons", "scheduled", "subjects"]);
});

test("a teacher copies standard hours, fills the week and preserves an existing class", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid, subjectid } = env.group;
    const week = require("../../locales/en.json").weekPlan;
    const staff = await signIn(env, teacher);
    await tab(staff, "Registry");
    await button(staff, "Schedule").click();
    await button(staff, week.title).click();
    await button(staff, /^Use times from/).click();
    await button(staff, /^08:00 – 09:00/).click();
    await staff.getByRole("checkbox", { name: "Monday", exact: true }).click();
    await button(staff, week.apply).click();
    await button(staff, /^Day /).click();
    await staff.getByRole("radio", { name: "Tuesday" }).click();
    await text(staff, /Already scheduled/).first().waitFor();
    assert.equal(await staff.getByRole("checkbox", { name: /08:00/ }).count(), 0);
    await button(staff, /^Day /).click();
    await staff.getByRole("radio", { name: "Monday" }).click();
    const cell = staff.getByRole("checkbox", { name: /^08:00/ });
    await cell.click();
    assert.ok(await cell.isChecked());
    await accessibility(staff, "Weekly planner");
    await button(staff, week.save).click();
    await staff.waitForURL(env.site + "/registry/schedule");
    const result = await alice.request("classes/get", { classid });
    assert.equal(result.data.standardPeriods, undefined);
    for (const day of [1, 2, 4]) {
        assert.deepEqual(result.data.schedule.find(entry => entry.day === day).hours[0].subjects, [subjectid]);
    }
    await button(staff, week.title).click();
    await button(staff, /^Standard periods 1/).click();
    await button(staff, /^08:00 – 09:00/).click();
    await confirm(staff, week.remove, week.removeHint);
    await button(staff, week.save).click();
    await staff.waitForURL(env.site + "/registry/schedule");
    const updated = (await teacher.request("classes/get", { classid })).data;
    assert.deepEqual(updated.standardPeriods, []);
    assert.deepEqual(updated.schedule.map(entry => entry.hours), result.data.schedule.map(entry => entry.hours));
});

test("a day shows free seats, anonymises classmates and allows a different time on the same day", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob, classid, subjectid } = env.group;
    const date = new Date(Date.now() + 11 * 86400_000);
    const day = date.toISOString().slice(0, 10);
    const dates = ["08:00", "09:00"].map(time => ({ day: day + "T" + time + ":00.000Z", availability: 2, students: [] }));
    const { data: lessonid } = await teacher.request("classes/lessons/add", {
        classid, subjectid, title: "Two sessions", isExam: true, isScheduled: true,
        date: day, time: "08:00", booking: { dates, lock: false, exclude: [] },
    });
    await bob.request("classes/scheduled/update", { lessonid, day: dates[0].day });
    const target = env.site + "/registry/lessons/" + lessonid;
    const first = await signIn(env, alice, mobile);
    await first.goto(target);
    await first.getByRole("img", { name: "Seat 1, Taken" }).waitFor();
    assert.equal(await first.getByRole("img", { name: /, Free$/ }).count(), 3);
    assert.doesNotMatch(await first.locator("body").innerText(), /Sample second|@second/);
    const choices = first.getByRole("radio");
    assert.equal(await choices.count(), 2);
    await choices.last().click();
    await button(first, /^Confirm /).click();
    await first.getByRole("img", { name: "Seat 1, Your seat" }).waitFor();
    await choices.first().click();
    await button(first, /^Confirm /).click();
    await first.getByRole("img", { name: "Seat 2, Your seat" }).waitFor();
    const staff = await signIn(env, teacher);
    await staff.goto(target);
    await staff.getByRole("img", { name: /Seat 1, Sample second/ }).waitFor();
    await staff.getByRole("img", { name: /Seat 2, Sample first/ }).waitFor();
    await accessibility(staff, "Class seat calendar");
    const result = await teacher.request("classes/scheduled/get", { lessonid });
    assert.deepEqual(result.data.dates.map(slot => slot.students), [[bob.member, alice.member], []]);

    // Choosing a student previews the move. Cancel must leave both slots intact.
    await button(staff, /Seats taken · 0 \/ 2/).click();
    await button(staff, examSchedule.assign).click();
    const aliceOption = staff.getByRole("radio", { name: /Sample first/ });
    await aliceOption.click();
    await staff.getByText(/^Move the booking from /).waitFor();
    await button(staff, commonActions.cancel).click();
    await aliceOption.waitFor();
    const unchanged = await teacher.request("classes/scheduled/get", { lessonid });
    assert.equal(unchanged.data._revision, result.data._revision);
    await aliceOption.click();
    await button(staff, commonActions.save).click();
    await staff.getByRole("img", { name: /Seat 1, Sample first/ }).waitFor();
    const moved = await teacher.request("classes/scheduled/get", { lessonid });
    assert.deepEqual(moved.data.dates.map(slot => slot.students), [[bob.member], [alice.member]]);
});

test("regular lessons and homework propose the next subject period and allow a manual override", async t => {
    const env = await lab(t, directory);
    const staff = await signIn(env, env.group.teacher);
    await tab(staff, "Home");
    for (const [kind, path, manual] of [
        ["Add lesson", "lessons", false], ["Add homework", "homework", false], ["Add homework", "homework", true],
    ]) {
        await button(staff, agenda.addWork).click();
        await button(staff, kind).click();
        await field(staff, "Title").fill(kind + (manual ? " by hand" : " from timetable"));
        const picker = button(staff, /^Choose from the timetable /);
        await picker.waitFor();
        assert.match(await picker.innerText(), /8:00 AM/);
        if (manual) {
            await picker.click();
            await staff.getByRole("radio", { name: booking.custom, exact: true }).click();
            await staff.locator("input[type=date]").fill("2035-02-23");
            await staff.locator("input[type=time]").fill("14:25");
        }
        const sent = staff.waitForRequest(request => request.method() === "POST"
            && request.url().endsWith("/classes/" + path + "/add"));
        await button(staff, "Create").click();
        const body = (await sent).postDataJSON();
        const instant = body.dueDate || body.date + "T" + body.time;
        const saved = new Date(instant);
        if (manual) assert.equal(saved.toISOString(), "2035-02-23T13:25:00.000Z");
        else {
            assert.match(saved.toLocaleString("en-GB", { timeZone: "Europe/Rome",
                weekday: "short", hour: "2-digit", minute: "2-digit" }), /^(Tue|Thu).*08:00/);
            assert.ok(saved.getTime() < Date.now() + 6 * 86400_000);
        }
        await staff.waitForURL(env.site + "/home");
    }
});

test("Search opens an editable draft and only the teacher can post it to the class", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid, subjectid } = env.group;
    const staff = await signIn(env, teacher);
    const student = await signIn(env, alice, mobile, { isMobile: true, hasTouch: true });
    const writes = [];
    for (const page of [staff, student]) page.on("request", request => {
        if (request.method() === "POST" && /\/(homework\/add|lessons\/add|personal\/update)$/.test(request.url())) writes.push(request);
    });
    await tab(staff, "Search");
    await field(staff, study.search).fill("Add homework for Art on 2035-02-23 at 14:25: Study shadows");
    await button(staff, /^Review for the class Group 4/).click();
    await staff.waitForURL(env.site + "/modal/review");
    assert.equal(await field(staff, "Title").inputValue(), "Study shadows");
    assert.equal(await staff.locator("input[type=time]").inputValue(), "14:25");
    await text(staff, searchActions.recipients).waitFor();
    assert.equal(writes.length, 0);
    await field(staff, "Title").fill("Sketch the shadows");
    await button(staff, "Create").click();
    await staff.waitForURL(env.site + "/ai");
    assert.equal(writes.length, 1);
    const body = writes[0].postDataJSON();
    assert.equal(body.classid, classid);
    assert.equal(body.subjectid, subjectid);
    assert.equal(body.title, "Sketch the shadows");
    assert.equal(body.dueDate, "2035-02-23T13:25:00.000Z");

    await tab(student, "Search");
    await field(student, study.search).fill("Sketch the shadows");
    await button(student, /^Sketch the shadows /).waitFor();
    await field(student, study.search).fill("Aggiungi i compiti di Art domani alle 14:15: Linee di fuga");
    await button(student, /^Review for my planner /).waitFor();
    assert.equal(await button(student, /^Review for the class /).count(), 0);
    await button(student, /^Review for my planner /).click();
    await student.waitForURL(env.site + "/modal/review");
    assert.equal(await field(student, planner.name).inputValue(), "Linee di fuga");
    assert.equal(await student.locator("input[type=time]").inputValue(), "14:15");
    assert.equal(writes.length, 1);
    const response = student.waitForResponse(item =>
        item.url() === env.api + "/api/personal/update" && item.status() === 200);
    await button(student, commonActions.save).click();
    await response;
    await student.waitForURL(env.site + "/ai");
    assert.equal(writes.length, 2);
    assert.match(writes[1].url(), /personal\/update$/);
    await field(student, study.search).fill("Open calendar");
    await button(student, searchActions.calendar).click();
    await student.waitForURL(env.site + "/calendar");
    await student.goto(env.site + "/modal/review");
    await text(student, searchActions.expired).waitFor();

    // Thursday has Art at 08:00. Neither opening nor editing this second
    // suggestion should publish anything without explicit confirmation.
    await field(staff, study.search).fill("Add lesson for Art on 2035-02-22: Shading");
    await button(staff, /^Review for the class Group 4/).click();
    await staff.waitForURL(env.site + "/modal/review");
    assert.equal(await staff.locator("input[type=date]").inputValue(), "2035-02-22");
    const time = staff.locator("input[type=time]");
    assert.equal(await time.inputValue(), "08:00");
    await time.fill("14:10");
    await field(staff, "Title").fill("Shading and light");
    assert.equal(await time.inputValue(), "14:10");
    assert.equal(writes.length, 2);
});

test("profiles stay within the class and its conversation requires a real membership", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const { chat } = require("../../locales/en.json");
    const page = await signIn(env, alice);
    const paths = [];
    page.on("request", request => {
        if (request.method() === "POST") paths.push(new URL(request.url()).pathname);
    });

    await button(page, "Group 4 Active").click();
    await button(page, "Teachers 1").click();
    await text(page, "Sample instructor").waitFor();
    await text(page, "@instructor").waitFor();
    await text(page, "Art").waitFor();
    await button(page, "Students 2").click();
    await text(page, "@second").waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /second@example\.test|instructor@example\.test/);
    assert.ok(!paths.some(path => /classmates|userInfo|users\/get/.test(path)));
    await button(page, profile.class.chat).click();
    const message = "Does anyone have a spare pencil?";
    await field(page, chat.message).fill(message);
    await button(page, commonActions.send).click();
    await text(page, message).waitFor();
    const other = await signIn(env, bob);
    await other.goto(page.url());
    await text(other, message).waitFor();
    await button(page, commonActions.back).click();
    await button(page, profile.class.chat).waitFor();
    await text(page, "@second").waitFor();

    paths.length = 0;
    await page.goto(env.site + "/profile/chat?classId=unknown");
    await text(page, chat.missing).waitFor();
    assert.ok(!paths.some(path => path.includes("/chat/")));
    await button(page, chat.all).click();
    await chatRow(page, "Group 4").waitFor();
});

test("teachers edit subject links in the library and can restore them from Deleted items", async t => {
    const env = await lab(t, directory);
    const open = async page => {
        await tab(page, "Registry");
        await button(page, "Resources").click();
    };
    const staff = await signIn(env, env.group.teacher);
    await open(staff);
    await button(staff, library.add).click();
    await button(staff, /^Subject Whole class/).click();
    await staff.getByRole("radio", { name: "Art", exact: true }).click();
    await field(staff, library.url).fill("https://example.test/lesson");
    await field(staff, commonActions.title).fill("Drawing");
    await staff.context().setOffline(true);
    await text(staff, accountSync.queueHint).waitFor();
    await button(staff, "Publish").click();
    await button(staff, new RegExp("^" + accountSync.pending)).waitFor();
    await staff.context().setOffline(false);
    await button(staff, /^Drawing Art/).click();
    await button(staff, library.editLink).click();
    await field(staff, commonActions.title).fill("Ink drawing");
    await button(staff, commonActions.save).click();
    const ink = page => button(page, /^Ink drawing Art/);
    await ink(staff).waitFor();

    const student = await signIn(env, env.group.alice, mobile);
    const libraryReads = [];
    student.on("request", request => {
        if (request.method() === "POST" && request.url() === env.api + "/api/resources/list") {
            libraryReads.push(request.postDataJSON());
        }
    });
    await tab(student, "Search");
    await field(student, study.search).fill("Ink drawing");
    const result = button(student, /^Ink drawing Resource/);
    await result.waitFor();
    await field(student, study.search).fill("Ink drawing Art");
    await result.click();
    await button(student, study.sourceRecord).waitFor();
    const reference = student.url();
    assert.doesNotMatch(reference, /Ink|drawing/i);
    await button(student, study.sourceRecord).click();
    await button(student, library.open).waitFor();
    assert.equal(await button(student, library.editLink).count(), 0);
    assert.ok(libraryReads.some(body => body.summary && !body.resourceId));
    assert.ok(libraryReads.some(body => body.summary && body.resourceId));
    assert.ok(libraryReads.some(body => !body.summary && body.resourceId));
    assert.doesNotMatch(JSON.stringify(libraryReads), /Ink|drawing/i);
    await button(student, library.all).click();
    await ink(student).waitFor();
    await field(student, commonActions.search).fill("art");
    await ink(student).click();
    await button(student, library.open).waitFor();
    assert.equal(await button(student, library.editLink).count(), 0);
    assert.equal(await button(student, commonActions.remove).count(), 0);
    await ink(staff).click();
    await confirm(staff, commonActions.remove, prompt(trash.itemPrompt, "Ink drawing"));
    await text(staff, library.empty).waitFor();
    await button(student, commonActions.refresh).click();
    await text(student, library.empty).waitFor();
    await student.goto(reference);
    await text(student, study.missing).waitFor();
    assert.equal(await button(student, study.sourceRecord).count(), 0);

    await tab(staff, "Profile");
    await button(staff, "Group 4 Active").click();
    await button(staff, trash.deletedItems).click();
    await confirm(staff, trash.restore, prompt(trash.restorePrompt, "Ink drawing"));
    await text(staff, trash.empty).waitFor();
    await open(student);
    await ink(student).waitFor();
});

// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { PDFDocument } = require("pdf-lib");
const { lab } = require("./browser-lab");
const { accessibility } = require("./browser-quality");
const { directory, mobile, openPage, signIn, assign, readyWorker, button, field, text, confirm, tab } = require("./browser-helpers");
const { trash, register, management, planner, booking, agenda, examSchedule, accountSync, library, study, family, commonActions, welcome } = require("../../locales/en.json");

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
    await button(page, /^Chemistry Sample/).click();
    await button(page, trash.subjects).waitFor();
    await accessibility(page, "Edit subject");
    await confirm(page, trash.subjects, prompt(trash.itemPrompt, "Chemistry"));
    await button(page, "Add subject").waitFor();
    assert.equal(await button(page, /^Chemistry Sample/).count(), 0);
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
    await confirm(staff, "Publish grade", register.publishPrompt);
    await text(staff, "Drawing · 8 / 10").waitFor();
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
    await text(other, register.noGrades).waitFor();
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
    await button(one, "Open").click();
    await field(one, "Title").waitFor();

    const two = await signIn(env, alice);
    await tab(two, "Registry");
    await button(two, /^My planner /).click();
    await text(two, "Linear perspective").waitFor();
    await button(two, "Open").click();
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
    await button(staff, "Publish").click();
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
    assert.match(await field(student, study.summary).inputValue(), /Light rays/);
    await button(student, study.save).click();
    await button(student, study.saved).waitFor();
    await button(student, /^Activity /).click();
    await student.getByRole("radio", { name: study.exercise }).click();
    await button(student, study.generate).click();
    const sheet = await field(student, study.exercise).inputValue();
    assert.match(sheet, /1\..*2\..*3\./s);
    await accessibility(student, "Worksheet preview");
    const pdf = await PDFDocument.load(await download(student, study.download));
    assert.equal(pdf.getTitle(), "Vanishing points");
    assert.ok(pdf.getPageCount() > 0);
    await item(staff).click();
    await confirm(staff, "Remove", library.remove);
    await text(staff, library.empty).waitFor();
    await button(student, "Refresh").click();
    await text(student, library.empty).waitFor();
});

test("legacy mail verification links to X-Center ID without changing the existing lesson URL", async t => {
    const env = await lab(t, directory);
    const source = await env.legacy();
    const page = await openPage(env.browser);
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
    await button(page, "Continue with X-Center ID").click();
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
    await sheet.getByText("512 KB of 10 MB").first().waitFor();
    await page.goto(env.site + "/registry/lessons/" + source.lessonid);
    await text(page, "Circles").waitFor();
    await text(page, "Mathematics").first().waitFor();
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
    await button(staff, "Lessons and exams").click();
    await text(staff, topic).first().click();
    await button(staff, "Edit").waitFor();
    const lesson = staff.url();
    await back(staff);
    await back(staff);
    await button(staff, "Homework").click();
    await text(staff, task).first().click();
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

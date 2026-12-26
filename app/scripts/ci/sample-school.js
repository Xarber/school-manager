// SPDX-License-Identifier: AGPL-3.0-only
// This fixture runs inside browser-lab only. It uses the school's real
// admission, resource and chat rules against in-memory records and mail.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { PDFDocument } = require("pdf-lib");

function sampleMail(mailbox, address) {
    const message = mailbox.findLast(item => item.to === address);
    return message?.text.match(/\b\d{6}\b/)?.[0];
}

async function publishForm(base, teacher, schoolId) {
    const destination = new URL(base);
    assert.equal(destination.hostname, "127.0.0.1");

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    page.drawText("Evergreen Academy    /    Sample form", { x: 48, y: 765, size: 12 });
    page.drawText("Art gallery visit", { x: 48, y: 715, size: 24 });
    page.drawText("Meet in the courtyard at 9 am. Please bring a sketchbook.", { x: 48, y: 670, size: 14 });
    page.drawText("Student   ____________________        Class   _______", { x: 48, y: 605, size: 14 });
    page.drawText("For practice only. Use fictional information.", { x: 48, y: 90, size: 12 });

    const body = new FormData();
    body.set("schoolId", schoolId);
    body.set("category", "form");
    body.set("title", "Art gallery visit");
    body.set("file", new Blob([await pdf.save()], { type: "application/pdf" }), "gallery.pdf");
    const result = await fetch(new URL("/api/resources/file", destination), {
        method: "POST", redirect: "error", headers: { "X-Test-Account": teacher.subject }, body,
    });
    await result.body.cancel();
    assert.equal(result.status, 200);
}

async function enroll({ group, admin, mailbox, base }) {
    const { teacher, alice, bob, classid } = group;
    const { id: schoolId } = await admin.request("schools/create", {
        name: "Evergreen Academy", city: "Sample City", domain: "school.example",
    });
    for (const actor of [teacher, alice]) {
        const email = actor.subject + "@school.example";
        await actor.request("schools/email", { schoolId, email });
        await actor.request("schools/verify-email", { schoolId, email, otp: sampleMail(mailbox, email) });
        const { code } = await admin.request("schools/verification-code", { schoolId });
        await actor.request("schools/join", { schoolId, code });
        if (actor === teacher) {
            const [member] = (await admin.request("schools/members", { schoolId })).data;
            await admin.request("schools/member", {
                schoolId, id: member.id, revision: member.revision, action: "appoint",
            });
        }
    }
    // Leave the second student outside the school to try both checks.
    mailbox.length = 0;
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + 10);
    date.setUTCHours(8, 0, 0, 0);
    await teacher.request("schools/event", {
        schoolId, title: "Art gallery visit", date: date.toISOString(), location: "Courtyard", revision: 0,
    });
    await publishForm(base, teacher, schoolId);
    const send = (actor, kind, target, text) => actor.request("chat/send", { kind, target, text, id: randomUUID() });
    await send(teacher, "school", schoolId, "The gallery visit form is in School documents. Meet in the courtyard at nine.");
    await send(teacher, "class", classid, "Which painting would you like to sketch at the gallery?");
    await send(alice, "class", classid, "I want to try the landscape by the window.");
    await send(bob, "direct", alice.subject, "Do you have a spare pencil for our visit?");
    return schoolId;
}

module.exports = { enroll, sampleMail };

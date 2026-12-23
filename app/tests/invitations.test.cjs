const test = require("node:test");
const assert = require("node:assert/strict");
const { invitationCode, validInvitation } = require("./load.cjs")("data/invitations.ts");

test("copying either invitation format preserves all digits without truncation", () => {
    for (const raw of ["1234-abcd-efab", "1234 abcdefAB", "1234ABCDEFAB"]) {
        assert.equal(invitationCode(raw), "1234-ABCD-EFAB");
        assert.ok(validInvitation(invitationCode(raw)));
        assert.equal(invitationCode(raw + "9020"), "1234-ABCD-EFAB-9020");
        assert.ok(validInvitation(invitationCode(raw + "9020")));
    }
    for (const raw of ["1234", "xx12-1234-1234", "1234-1234-1234-1234-0000", "1234-1234-1234-1"]) {
        assert.equal(validInvitation(invitationCode(raw)), false);
    }
});

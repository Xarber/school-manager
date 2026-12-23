// Older classes used four groups. Keep the final group when pasting an
// invitation, even if the first three groups would form a valid newer code.
export function invitationCode(input: string) {
    const value = input.toUpperCase().replace(/[\s-]/g, "");
    return value.replace(/(.{4})(?=.)/g, "$1-");
}

export function validInvitation(input: string) {
    return /^[A-F0-9]{4}(-[A-F0-9]{4}){2,3}$/.test(input);
}

// SPDX-License-Identifier: AGPL-3.0-only

// A pickup can retire the previous session before the response reaches
// the app. Finish saving its replacement before reacting to an old 401.
// This is separate from the storage queue because each operation needs
// to read and write the account, and sometimes replace its browser cookie.
let current = Promise.resolve();

export function serializeSessionChange<T>(change: () => Promise<T>): Promise<T> {
    const result = current.then(change);
    current = result.then(() => {}, () => {});
    return result;
}

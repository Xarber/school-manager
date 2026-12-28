// SPDX-License-Identifier: AGPL-3.0-only

// Limit whole feed reads, not individual records. Otherwise all the session
// lookups can get ahead of the memberships those same requests still need.
const parallel = 16;
const waitingLimit = 48;
// Leave 6.5 seconds of the local request budget for the last group.
const waitMs = 16_500;

function createFeedQueue({ schedule = setTimeout, cancel = clearTimeout } = {}) {
    const owners = new Map();
    const waiting = new Set();
    let active = 0;

    // Called after verifying the token. Sharing a slot never shares a
    // session, membership decision or response with the previous reader.
    return function enter(owner, response) {
        const count = owners.get(owner) || 0;
        if (response.destroyed || count >= 4 || waiting.size >= waitingLimit) return false;
        owners.set(owner, count + 1);

        return new Promise(resolve => {
            let timer;
            function start() {
                waiting.delete(start);
                if (timer !== undefined) cancel(timer);
                active++;
                resolve(true);
            }

            function leave() {
                response.off('close', leave);
                response.off('finish', leave);
                const left = owners.get(owner) - 1;
                if (left) owners.set(owner, left);
                else owners.delete(owner);

                if (waiting.delete(start)) {
                    // A queued client disconnected or ran out of time.
                    cancel(timer);
                    resolve(false);
                } else {
                    active--;
                    waiting.values().next().value?.();
                }
            }

            response.once('finish', leave);
            response.once('close', leave);
            if (active < parallel) start();
            else {
                waiting.add(start);
                timer = schedule(leave, waitMs);
            }
        });
    };
}

module.exports = { createFeedQueue };

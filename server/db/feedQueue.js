// SPDX-License-Identifier: AGPL-3.0-only

// Limit whole feed reads, not individual records. Otherwise all the session
// lookups can get ahead of the memberships those same requests still need.
const parallel = 16;
const waitingLimit = 48;
// Leave 6.5 seconds of the local request budget for the last group.
const waitMs = 16_500;

function createFeedQueue({ schedule = setTimeout, cancel = clearTimeout, now = Date.now } = {}) {
    const owners = new Map();
    const waiting = new Set();
    let active = 0;
    let recoverUntil = 0;

    // Called after verifying the token. Sharing a slot never shares a
    // session, membership decision or response with the previous reader.
    function enter(owner, response) {
        const count = owners.get(owner) || 0;
        if (response.destroyed || count >= 4) return false;
        if (waiting.size >= waitingLimit) {
            // Give refused readers a chance to open their first page before
            // the next wave of automatic refreshes. One timestamp per process.
            recoverUntil = now() + 120_000;
            return false;
        }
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
    }

    enter.recovering = () => now() < recoverUntil;
    return enter;
}

// Omit the hint on ordinary responses, including direct conversations.
function slowPolling(res) {
    return res.locals?.enterFeed?.recovering?.() || undefined;
}

module.exports = { createFeedQueue, slowPolling };

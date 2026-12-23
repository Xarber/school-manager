const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

function fixture(platform = "ios") {
    const device = { level: 1, verified: false, value: null };
    const lock = load("utils/deviceLock.ts", undefined, {
        "expo-local-authentication": {
            SecurityLevel: { NONE: 0 },
            getEnrolledLevelAsync: async () => device.level,
            authenticateAsync: async options => {
                device.policy = options;
                return { success: device.verified };
            },
        },
        "expo-secure-store": {
            getItemAsync: async () => device.value,
            setItemAsync: async (key, value) => { device.value = value; },
        },
        "@/constants/i18n": { t: key => key },
        "react-native": { Platform: { OS: platform, Version: 31 } },
    });
    return { lock, device };
}

test("a previous device lock is retained even after a profile update", async () => {
    const { lock, device } = fixture();
    const enabled = { enabled: true, background: true };
    assert.deepEqual({ ...await lock.readDeviceLock(enabled) }, enabled);
    assert.deepEqual({ ...await lock.readDeviceLock(lock.off) }, enabled);
    device.value = "{}";
    await assert.rejects(() => lock.readDeviceLock(lock.off));
});

test("cancelled, missing or rejected device verification cannot grant access or disable the lock", async () => {
    const { lock, device } = fixture("android");
    const enabled = { enabled: true, background: false };
    device.verified = true;
    await lock.changeDeviceLock(enabled);
    assert.equal(device.policy.disableDeviceFallback, false);
    assert.equal(device.policy.biometricsSecurityLevel, "strong");
    device.level = 0;
    await assert.rejects(() => lock.verifyDeviceOwner());
    await assert.rejects(() => lock.changeDeviceLock(lock.off));
    device.level = 1;
    device.verified = false;
    assert.equal(await lock.verifyDeviceOwner(), false);
    assert.equal(await lock.changeDeviceLock(lock.off), null);
    assert.equal((await lock.readDeviceLock(lock.off)).enabled, true);
    device.verified = true;
    assert.equal((await lock.changeDeviceLock(lock.off)).enabled, false);
    assert.equal((await lock.readDeviceLock(enabled)).enabled, false);
});

test("web never offers or claims device authentication", async () => {
    const { lock, device } = fixture("web");
    assert.equal((await lock.readDeviceLock({ enabled: true, background: true })).enabled, false);
    await assert.rejects(() => lock.verifyDeviceOwner());
    assert.equal(device.value, null);
});

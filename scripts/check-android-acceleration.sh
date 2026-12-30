#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail

if [[ ${RUNNER_ENVIRONMENT:-} != github-hosted || ${RUNNER_OS:-} != Linux || ${GITHUB_ACTIONS:-} != true ]]; then
    echo "This setup is only for disposable GitHub Linux runners." >&2
    exit 1
fi

# The device can reappear between the phone and tablet, even after a
# successful preflight. Reapply the same runner-only ACL on device events.
runner=$(id -u)
rule=/run/udev/rules.d/99-school-manager-kvm.rules
if [[ ! -f $rule ]]; then
    sudo mkdir -p /run/udev/rules.d
    printf 'ACTION=="add|change", SUBSYSTEM=="misc", KERNEL=="kvm", RUN+="/usr/bin/setfacl -m u:%s:rw /dev/kvm"\n' "$runner" |
        sudo tee "$rule" > /dev/null
    sudo udevadm control --reload
fi

# Verify the rule on this device before trying to start an emulator.
sudo udevadm trigger --action=change --subsystem-match=misc --sysname-match=kvm --settle
if [[ ! -r /dev/kvm || ! -w /dev/kvm ]]; then
    echo "The runner cannot open /dev/kvm after the device change." >&2
    exit 1
fi
"$ANDROID_HOME/emulator/emulator" -accel-check

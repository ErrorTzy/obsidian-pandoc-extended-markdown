#!/usr/bin/env bash
# Run a command in an invisible desktop, such as E2E tests, whose windows then neither take
# the focus nor receive keys. It needs KWin and Bubblewrap, and uses an idle graphics card,
# or else the CPU.
#
# Usage: hidden-desktop.sh <command> [argument...]
# E2E_GPU=nvidia|intel|cpu selects what renders the windows.
set -euo pipefail

readonly MIN_FREE_NVIDIA_PERCENT=75
readonly MAX_NVIDIA_LOAD_PERCENT=10
readonly MIN_INTEL_IDLE_PERCENT=80
readonly EGL_VENDORS=/usr/share/glvnd/egl_vendor.d

# Programs such as ComfyUI pause between tasks, but keep their memory meanwhile.
is_nvidia_idle() {
    local load free total
    for _ in 1 2 3 4 5 6; do
        IFS=', ' read -r load free total < <(nvidia-smi --id=0 --format=csv,noheader,nounits \
            --query-gpu=utilization.gpu,memory.free,memory.total 2>/dev/null) || return 1
        [[ $load =~ ^[0-9]+$ && $free =~ ^[0-9]+$ && $total =~ ^[0-9]+$ ]] || return 1
        ((load <= MAX_NVIDIA_LOAD_PERCENT && free * 100 >= total * MIN_FREE_NVIDIA_PERCENT)) || return 1
        sleep 0.5
    done
}

# The i915 driver counts the milliseconds in which the card sleeps.
is_intel_idle() {
    local counter before after
    counter=$(compgen -G '/sys/class/drm/card*/gt/gt0/rc6_residency_ms' | head -n 1) || return 1
    before=$(<"$counter")
    sleep 1
    after=$(<"$counter")
    (((after - before) / 10 >= MIN_INTEL_IDLE_PERCENT))
}

find_gpu() {
    if is_nvidia_idle; then echo nvidia; elif is_intel_idle; then echo intel; else echo cpu; fi
}

gpu=${E2E_GPU:-$(find_gpu)}
case $gpu in
    nvidia)
        export KWIN_COMPOSE=O2 __GLX_VENDOR_LIBRARY_NAME=nvidia
        export __EGL_VENDOR_LIBRARY_FILENAMES=$EGL_VENDORS/10_nvidia.json
        ;;
    intel)
        export KWIN_COMPOSE=O2 __GLX_VENDOR_LIBRARY_NAME=mesa
        export __EGL_VENDOR_LIBRARY_FILENAMES=$EGL_VENDORS/50_mesa.json
        ;;
    cpu)
        export KWIN_COMPOSE=Q LIBGL_ALWAYS_SOFTWARE=1 __GLX_VENDOR_LIBRARY_NAME=mesa
        export __EGL_VENDOR_LIBRARY_FILENAMES=$EGL_VENDORS/50_mesa.json
        ;;
    *)
        echo "Unknown E2E_GPU: $gpu" >&2
        exit 2
        ;;
esac
echo "Invisible desktop rendered by: $gpu"

# KWin keeps its settings here, and not in those of the real desktop.
config=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.obsidian-cache/hidden-desktop
mkdir -p "$config"
# This bus starts no services, such as portals of the desktop environment.
cat > "$config/bus.conf.$$" <<'BUS'
<busconfig>
  <type>session</type>
  <listen>unix:tmpdir=/tmp</listen>
  <auth>EXTERNAL</auth>
  <policy context="default">
    <allow send_destination="*"/>
    <allow receive_sender="*"/>
    <allow own="*"/>
  </policy>
</busconfig>
BUS
# Other desktops can start at the same time, and must not read a part of the file.
mv "$config/bus.conf.$$" "$config/bus.conf"

HIDDEN_DESKTOP_COMMAND=$(printf '%q ' "$@")
export HIDDEN_DESKTOP_COMMAND
# Obsidian has to use the X11 server of KWin.
unset WAYLAND_DISPLAY DISPLAY
export XDG_SESSION_TYPE=x11
# The sockets of the real desktop are hidden. All processes end with the namespace, so none
# stays in the background, even after Ctrl+C.
XDG_CONFIG_HOME=$config XDG_STATE_HOME=$config \
    exec bwrap --dev-bind / / --proc /proc --unshare-pid --die-with-parent \
    --perms 1777 --tmpfs /tmp/.X11-unix --perms 0700 --tmpfs "$XDG_RUNTIME_DIR" \
    dbus-run-session --config-file="$config/bus.conf" -- \
    kwin_wayland --virtual --xwayland --no-lockscreen --no-global-shortcuts --socket "hidden-desktop-$$" \
    --exit-with-session "bash -c 'unset WAYLAND_DISPLAY; exec 2>&1; eval \"\$HIDDEN_DESKTOP_COMMAND\"'" \
    2> "$config/kwin.log"

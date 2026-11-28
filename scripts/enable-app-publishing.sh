#!/usr/bin/env bash
# One-time, owner-run setup on the existing managed VPS.
set -Eeuo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 022
base=/opt/flyingobjects
area=$base/app-publishing
apps=$area/builds
publisher=maestro
unit=flyingobjects.service
rule=/etc/polkit-1/rules.d/49-flyingobjects-publish.rules
die() { echo "$*" >&2; exit 1; }
[[ $EUID == 0 && ${SUDO_USER:-} == "$publisher" ]] || die "Run with sudo from the maestro account."
[[ -f $base/.managed && ! -L $base && $(stat -c %u "$base") == 0 ]] || die "Managed installation required."
[[ $(systemctl show "$unit" -p User --value) == flyingobjects ]] || die "Unexpected service account."
systemctl is-active --quiet "$unit"
[[ -x /usr/lib/polkit-1/polkitd && -d /etc/polkit-1/rules.d ]] || die "The system polkit service is required."
exec 9>/run/lock/flyingobjects-deploy.lock
flock -n 9 || die "Another deployment is running."
if [[ -e $area || -L $area ]]; then
  [[ -d $area && ! -L $area && $(stat -c '%u:%a' "$area") == 0:755 && -f $area/.managed ]] || die "Unexpected publishing directory."
else
  install -d -m 0755 "$area"
  touch "$area/.managed"
fi
touch "$area/lock"
chmod 0644 "$area/lock"
exec 8<"$area/lock"
flock -n 8 || die "Another app release is running."
if [[ -e $apps || -L $apps ]]; then
  [[ -d $apps && ! -L $apps && $(stat -c '%U:%a' "$apps") == "$publisher:755" ]] || die "Unexpected builds directory."
else
  install -d -o "$publisher" -m 0755 "$apps"
fi
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
cat > "$temp/rule" <<'RULE'
// Managed by Flying Objects. Allow only this service restart.
polkit.addRule(function(action, subject) {
    if (subject.user === "maestro" &&
        action.id === "org.freedesktop.systemd1.manage-units" &&
        action.lookup("unit") === "flyingobjects.service" &&
        action.lookup("verb") === "restart") {
        return polkit.Result.YES;
    }
});
RULE
if [[ -e $rule || -L $rule ]]; then
  [[ ! -L $rule ]] && cmp -s "$temp/rule" "$rule" || die "Existing polkit rule differs; review it first."
else
  install -o root -g root -m 0644 "$temp/rule" "$rule"
fi
if [[ $(readlink "$base/current") != "$apps/current" ]]; then
  current=$(readlink -e "$base/current")
  [[ $current == "$base/releases/"* && -f $current/dist/index.html && -f $current/server/server.mjs ]] || die "Unexpected active release."
  # Only the unprivileged publisher ever writes inside builds/.
  runuser -u "$publisher" -- ln -sfT "$current" "$apps/current"
  link=$(mktemp -d "$base/.publish-setup.XXXXXXXX")
  ln -s "$apps/current" "$link/current"
  mv -Tf "$link/current" "$base/current"
  rmdir "$link"
fi
echo 'Routine publishing is enabled. Run bash scripts/update.sh as maestro.'

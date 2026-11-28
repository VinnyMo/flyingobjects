# Observation archive operations

The SQLite observation archive lives at `/var/lib/flyingobjects/observations.sqlite`. Treat the whole database, its WAL files and every snapshot as private. The server archive contains submitted image derivatives, case records, invitation hashes, session hashes and private moderation data. Original photographs, exact coordinates and precise UTC capture times reside in the observer’s browser IndexedDB. Server backups cover submitted copies only. Nginx serves the frontend from a separate directory. Public image requests must go through the application's publication checks.

## Media processing

The Ubuntu service uses `/usr/bin/python3 -I` and the system `python3-pil` package. On this VPS that interpreter has Pillow 10.2.0 with JPEG and zlib codecs. The worker receives an individual image on stdin and emits a fresh JPEG on success. It permits single-frame JPEG and PNG, accepts at most 10 MiB and 50 million pixels, and limits input dimensions to 16,000 pixels per side. The worker bounds process memory and CPU, applies EXIF orientation, scales to at most 1,600 pixels and copies only the pixels into a new encoder buffer. The original stays private. A public reviewer still needs to inspect the actual picture for addresses, faces or landmarks that could identify the observer. [Pillow image verification](https://pillow.readthedocs.io/en/stable/reference/Image.html#PIL.Image.Image.verify) · [EXIF orientation](https://pillow.readthedocs.io/en/stable/reference/ImageOps.html#PIL.ImageOps.exif_transpose)

The image worker tests exercise JPEG EXIF, ICC profiles, PNG text, transparency, orientation, thumbnail sizing, malformed inputs and animation. A synthetic 4032 × 3024 solid-color JPEG test on this VPS used 92 MiB peak RSS and 0.57 seconds. Size, compression and codec affect real workloads.

## Back up the archive

Run these commands in the VPS administrator terminal. The utility opens the source read-only and takes a consistent SQLite online backup, including committed WAL transactions. Each snapshot is integrity-checked and foreign-key-checked before publication under a new filename with mode 0600. File, WAL and journal data are all accounted for by the SQLite API. Keep backups outside the application state and web roots. [SQLite online backup](https://www.sqlite.org/backup.html)

```bash
cd /home/maestro/flyingobjects
sudo install -d -o root -g root -m 0700 /var/backups/flyingobjects-observations
archive_snapshot="/var/backups/flyingobjects-observations/observations-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
sudo /usr/bin/python3 -I scripts/alpha-backup.py "$archive_snapshot"
```

The backup is a full additional copy of the database. Reserve enough storage for the new copy and keep backups within your own retention budget. An on-host file provides rollback after application errors; surviving a VPS loss requires a separately controlled, encrypted off-host copy. This script performs a manual backup. The API-key environment file and separate service state are covered by the operator's own backup policy.

## Verify or restore a snapshot

To rehearse recovery, use a fresh directory created by `mktemp` and the exact snapshot path. The second invocation creates an independent database file from the snapshot and repeats the integrity and foreign-key checks. It leaves the production service online.

```bash
cd /home/maestro/flyingobjects
restore_work=$(sudo mktemp -d /var/backups/flyingobjects-observations/restore.XXXXXXXX)
sudo /usr/bin/python3 -I scripts/alpha-backup.py --source "$archive_snapshot" "$restore_work/observations.sqlite"
```

For an actual recovery, the following owner-run sequence stops the service, stages the verified file on the state filesystem, and moves the previous database and all its sidecars into a root-only recovery directory. Review the snapshot date, free space and potential loss of observations created after that date before running it. Restore with a compatible application release. A restored session table can revive earlier credentials, and a restored public case can reverse a withdrawal. Reconcile both before returning the service to public access.

```bash
sudo bash -s -- "$restore_work/observations.sqlite" <<'RECOVER'
set -euo pipefail
state=/var/lib/flyingobjects
prior=$(mktemp -d "$state/recovery.XXXXXXXX")
install -m 0600 -o flyingobjects -g flyingobjects "$1" "$prior/replacement.sqlite"
systemctl stop flyingobjects.service
for suffix in '' -wal -shm -journal; do
    path="$state/observations.sqlite$suffix"
    if [[ -e $path ]]; then mv -- "$path" "$prior/"; fi
done
mv -- "$prior/replacement.sqlite" "$state/observations.sqlite"
echo "Previous archive and sidecars preserved in $prior"
RECOVER
```

After reconciling publication and session state, run `sudo systemctl start flyingobjects.service`, check `systemctl is-active flyingobjects.service`, check `curl -fsS http://127.0.0.1:4763/api/health`, and inspect a known approved case and its sanitized photo. Retain the previous archive and its matching sidecars until verification is complete. If recovery must be reversed, keep the service stopped while moving the replacement database and all its sidecars into a separate recovery directory and restoring the previous matching set.

The automated rehearsal uses synthetic BLOBs, commits data while WAL is active, verifies snapshot permissions, rejects overwrite, restores the snapshot to another path and checks the original bytes. Run `/usr/bin/python3 -I test/alpha_backup.py` from the checkout.

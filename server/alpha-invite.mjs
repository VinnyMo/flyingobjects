// Run locally as the service account. The secret goes only to the operator's terminal.
import { openArchive, grant } from "./archive-db.mjs";
const role = process.argv[2];
if (role !== "observer" || !process.argv[3] || !process.stdout.isTTY) {
  console.error(
    "Run alpha-invite.mjs observer CASE_ID after verifying legacy ownership.",
  );
  process.exit(2);
}
const db = openArchive(process.env.STATE_DIRECTORY || "/var/lib/flyingobjects");
try {
  console.log(grant(db, role, Date.now(), process.argv[3]));
} finally {
  db.close();
}

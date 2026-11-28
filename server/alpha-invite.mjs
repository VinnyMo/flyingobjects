// Run locally as the service account. The secret goes only to the operator's terminal.
import { openArchive, grant } from "./archive-db.mjs";
const role = process.argv[2];
if (!["admin", "observer"].includes(role) || !process.stdout.isTTY) {
  console.error("Run alpha-invite.mjs admin|observer in your own terminal.");
  process.exit(2);
}
const db = openArchive(process.env.STATE_DIRECTORY || "/var/lib/flyingobjects");
try {
  console.log(grant(db, role, Date.now(), process.argv[3]));
} finally {
  db.close();
}

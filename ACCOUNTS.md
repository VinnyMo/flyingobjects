# Accounts and moderation

Guests can explore all public sections, capture photographs and keep private drafts on this device. Observers choose a unique pseudonymous username and a password. Public registration always creates an observer. Passwords use individual random salts and scrypt. Sign-in is limited to 60 attempts per minute service-wide, registrations to 100 per day, and concurrent password derivations to two. The Nginx request and connection limits also apply. These controls limit automated traffic and can temporarily affect legitimate users during abuse.

Sessions use hashed random tokens, seven-day expiry and Secure, HttpOnly, SameSite=Strict host cookies. Write requests require the application origin and a custom header. Changing a password requires the current password and invalidates other sessions. Signed-in users of legacy accounts without a username can add credentials to the same account from Account. Their existing submissions keep the same owner.

## Provisioning and migration

The first alpha 3 deployment runs in the owner's interactive sudo terminal. It displays existing account counts by role, stops only the Flying Objects backend and takes a private SQLite online backup with integrity and foreign-key checks. The backup lives in the printed deployment backup directory as pre-account-migration.sqlite. With no prior database the installer initializes a new archive. Routine app updates skip this migration after the schema and administrator checks pass.

The operator enters the administrator username and password using a hidden password prompt. One existing administrator retains its account ID. If several legacy administrators exist, the operator selects the ID to retain and the script converts the other accounts to moderators. Existing usernames belonging to another account cannot be claimed. The migration preserves observations, photos, existing observer password hashes and ownership. Resetting administrator credentials revokes the administrator's sessions. A partial unique SQLite index permits only one administrator.

Activate and provision from the built checkout:

```bash
sudo bash /home/maestro/flyingobjects/scripts/deploy.sh
```

The interactive provisioner inside that deployment runs as the service account. The administrator can subsequently reset their password from the VPS terminal:

```bash
sudo -u flyingobjects /usr/bin/python3 -I /opt/flyingobjects/current/server/admin.py reset
```

Public HTTP routes cannot grant the administrator role. To inspect role counts without displaying credentials:

```bash
sudo -u flyingobjects /usr/bin/python3 -I /opt/flyingobjects/current/server/admin.py inspect
```

## Moderators

From **Menu → Administration**, generate a moderator invitation and deliver it privately to the intended observer. The raw code is displayed once. SQLite stores its hash and a separate invitation ID. Each code expires after 24 hours and can be revoked before use. The observer signs in to their existing account and opens **Account → Moderator invitation**. Redeeming a code promotes that account and preserves its submissions.

Moderators can review cases, reports, proposed explanations and historical associations. Administrators also manage invitations, disable or restore accounts, remove moderator privileges, inspect aggregate operations and read the staff audit history. Role changes, invitation decisions and moderation actions are recorded. Disabling an account or removing its staff role ends its sessions. The public case history remains separate from the private staff audit.

## Recovery

There is no email recovery or automatic identity verification. Use a password manager. While signed in, named users must know their current password to change it. An operator may restore a legacy observer session after independently verifying ownership using the documented local tool and an existing case UUID. Deliver the resulting code privately and direct the owner to /#recover. A public case ID alone does not establish ownership. Recovery of a legacy session preserves the account ID and allows an unnamed account to choose credentials. A recovery code is not a password reset for a named account. When ownership cannot be verified, preserve the old account and allow a new observer registration. The terminal reset above is reserved for the administrator.

For archive restoration, including the possibility of restoring older session or publication state, follow [archive operations](ALPHA_OPERATIONS.md).

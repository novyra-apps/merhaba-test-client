# Testing setup

A permanent, internal test rig for the app, the server and the admin console. It is not a
user-facing build and nothing here is meant for real accounts.

## Accounts

| Who | Identity | What it is for |
| --- | --- | --- |
| Test peer | `test-peer@example.invalid`, display name `Test Peer`, id `c84d6da2-655f-40ee-8f20-e77d30b2d527` | The desktop side of a call or a random match. Permanent: never deleted. Accepted friend of the owner's two accounts. |
| Test admin | `test-admin@example.invalid` | Exercising the reports queue and moderation actions without touching the owner's real admin account. Role: `moderator` (`users.read`, `reports.*`, `appeals.read`, `users.sanction`). |

The test admin's password lives in the vault as **Merhaba test admin console**. The copy link
shown when it was created is the only way to read it; it stops working when the password changes.

## Signing in to the test client

The client signs in with a key, not with Google and not with a refresh token that rotates after
one use, so a saved link keeps working:

```
https://raw.githack.com/novyra-apps/merhaba-test-client/<commit>/index.html#dev=<DEV_TOKEN_SECRET>&to=<friend user id>
```

`<commit>` is the commit on `main` of this repository: pinning the commit is what makes the CDN
serve the current page instead of a cached one. The `#` fragment never leaves the browser.

The page calls `POST /v1/dev/token` with that key, receives an access token (15 minutes) and
renews it by itself. Rotating the key means changing `DEV_TOKEN_SECRET` on the server and
reloading with the new value; nothing else has to change.

## Admin console

`https://merhaba-server.onrender.com/admin` — sign in with `test-admin@example.invalid` and the
password from the vault item above.

## Server settings that make this work

| Variable | Effect when set | Effect when unset |
| --- | --- | --- |
| `DEV_TOKEN_SECRET` + `DEV_TEST_USER_ID` | `POST /v1/dev/token` exists and can only ever mint a token for that one account | the route does not exist at all |
| `CORS_ORIGINS` | that origin (comma separated) gets CORS headers and an answer to `OPTIONS` | no CORS headers are sent; the app, which never sends `Origin`, is unaffected |

To switch the whole rig off, unset both. The test accounts stay in the database but nothing can
sign in as them without a password or a token.

## What each test covers

| Test | Steps | What to read |
| --- | --- | --- |
| Ring with the app closed | Close the app completely on the phone, then press **اتصل على الصديق** in the client | `invite →` line with the call id, then `call_accepted` in the client log. The phone must ring while closed; that is the FCM path. |
| Audio and video | Both sides press search at the same time, or accept the call | `ICE: connected`, then incoming audio and video bytes and `audioLevel` in the chips |
| Reports and moderation | Open a report from the app, then work it in the admin console | the report appears in the queue with its session context; the action lands in the audit log |

The cloud browser has no camera or microphone, so the client builds a synthetic stream instead:
a moving test pattern and a 440 Hz tone. A phone on the other side sees and hears real media.

## Rules while the rig is in use

- The test admin is `moderator`, but it acts **only on test accounts** (`test-peer`, `test-admin`).
  No action, sanction or edit on the owner's real account or on any real user, not even to try it
  out. When a case needs a "real user", create another fake test account and use that.
- If an action on a non-test account is ever unavoidable: stop and ask first.
- When the current round of testing is over: unset `DEV_TOKEN_SECRET` and `DEV_TEST_USER_ID` on the
  server, and put the test admin back on a narrower role (`support`).

## Limits and isolation

- The test peer is an ordinary account: it sees only what any account sees, and only when it is
  in the queue or in a call. It is never in the queue unless someone presses search in the client.
- The test admin holds `moderator`, which can read and sanction real users. Use it on the test
  peer only. Its password is in the vault, not in this repository and not in the page.
- No secret lives in this repository. The dev key and the friend id travel in the URL fragment.

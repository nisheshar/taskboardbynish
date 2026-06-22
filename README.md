# Tasks

A dead-simple personal task board. One page, five columns — **New, In Progress,
Urgent, Backlog, Done** — that live-sync across every device in real time
(Firestore). Add a task on your phone and it appears on the always-on screen
without a reload.

- **Single user.** Only `REPLACE_ME_OWNER_EMAIL` can sign in (Google).
- **Live.** Real-time updates via Firestore `onSnapshot`, with offline
  persistence so the always-on display rides out network blips and resyncs.
- **Mobile friendly.** Columns stack on phones; drag-to-move on desktop,
  tap the per-card dropdown to move on mobile.
- **Read-only bot API.** A Cloud Function returns the board as JSON.

> **No Firebase project is wired up in this repo.** Every project-specific value
> is a `REPLACE_ME_*` placeholder. Follow the one-time setup below to point it at
> your own Firebase project.

## One-time setup

1. **Create a Firebase project** (Console → Add project).
2. **Add a Web app** (Project settings → Your apps → Web) and paste its config
   into `dist/firebase-config.js`, replacing every `REPLACE_ME_*`.
3. Put the same **project ID** in `.firebaserc` (`REPLACE_ME_PROJECT_ID`).
4. **Set the owner email** — replace `REPLACE_ME_OWNER_EMAIL` in all three
   places listed under [Where the owner email lives](#where-the-owner-email-lives)
   with the Google account that should own the board.
5. **Enable Google sign-in:** Authentication → Sign-in method → Google.
6. **Enable Firestore:** Build → Firestore Database → Create database.
7. Install function deps: `cd functions && npm install`.

## Deploy

```bash
firebase deploy --only firestore:rules,functions,hosting
```

The board is then served from your Firebase Hosting URL.

## Read-only API (for a bot)

Set the API key once (stored as a Functions secret):

```bash
firebase functions:secrets:set TASKS_API_KEY
firebase deploy --only functions   # redeploy so the function picks up the secret
```

Call it (any one of these auth styles works):

```bash
curl -H "x-api-key: $KEY"            https://us-central1-<project>.cloudfunctions.net/tasksApi
curl -H "Authorization: Bearer $KEY" https://us-central1-<project>.cloudfunctions.net/tasksApi
curl "https://us-central1-<project>.cloudfunctions.net/tasksApi?key=$KEY&category=urgent"
```

Response shape:

```json
{
  "generatedAt": "2026-06-20T17:00:00.000Z",
  "count": 3,
  "counts": { "new": 1, "in_progress": 0, "urgent": 1, "backlog": 0, "done": 1 },
  "categories": ["new", "in_progress", "urgent", "backlog", "done"],
  "tasks": [ { "id": "...", "title": "...", "category": "urgent", "createdAt": "...", "updatedAt": "..." } ],
  "byCategory": { "urgent": [ ... ], "new": [ ... ], ... }
}
```

The API is **read-only** and goes through the Admin SDK, so Firestore stays
locked to the owner — nothing is publicly readable except through this keyed
endpoint.

## Where the owner email lives

The owner account (`REPLACE_ME_OWNER_EMAIL`) is enforced in three places — keep
them in sync:

- `dist/index.html` — `OWNER_EMAIL`
- `firestore.rules` — `isOwner()` (lowercase the address here)
- `functions/index.js` — `OWNER_EMAIL`

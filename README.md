# ConnectHub

A social web app for friends: photo posts, 24-hour stories, messages, and voice and video calls. It looks like photo prints on a light table, with stories on a strip of film.

## Try it without any keys

```
npm install
npm run demo
```

Open http://localhost:3000 and log in as `nadia@example.com` with the password `demo1234`. In a second browser, log in as `rafiq@example.com` to message and call yourself. This uses sample data and a small stand-in for Supabase in `demo`. Nothing leaves your computer, and changes disappear when you stop it.

## Features

- **Feed:** post text and photos, like, comment, and switch between friends and everyone.
- **Stories:** share a picture or a short video with friends for 24 hours.
- **Friends:** search by name or username, send, cancel, accept or decline requests, and remove a friend.
- **Messages:** real-time chat with online status, unread counts and read notes.
- **Calls:** voice and video calls straight between two browsers, for friends only.
- **Activity:** live alerts for likes, comments and friend requests.
- **Profiles:** picture, bio, posts and photos.
- **Accounts:** email or Google sign-in, and password reset by email.

Photos are made smaller before upload, which also removes hidden details such as where they were taken. Dark mode follows your device.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Supabase (database, sign-in, storage and real-time updates), WebRTC

## Run it with your own Supabase project

1. Copy `.env.example` to `.env.local` and fill in the two Supabase values.
2. In Supabase's SQL editor, run `supabase/schema.sql`, then `supabase/migrations/20261229_rules.sql`. If you already set up an older version, back up the database, put this version online, then run only the second file. It also creates the storage buckets.
3. In the sign-in settings, add your site's address followed by `/auth/callback` to the allowed redirect addresses. Turn on Google there if you want it.
4. Run `npm run dev`.

Calls connect directly between the two people. Some strict office or mobile networks block that. Getting through them needs a paid relay (TURN) server, which isn't included.

## Where things are

| Folder | What it holds |
|---|---|
| `src/app` | Pages |
| `src/components/Provider.tsx` | Friends, unread counts and everything that arrives live |
| `src/components/Calls.tsx` | Voice and video calls |
| `src/lib/social.ts` | Data types and small rules, covered by `npm test` |
| `supabase` | Tables and access rules |

`IMPLEMENTATION_PLAN.md`, `PROGRESS.md` and the Word document describe the first version, so some details in them are out of date.

## Tests

- `npm test` checks the rules in `src/lib/social.ts`.
- `npm run test:e2e` builds the app and tests it on desktop and phone sizes, including a video call between two people. It needs Google Chrome.

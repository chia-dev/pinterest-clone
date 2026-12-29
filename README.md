# Oddment

A visual pin board: collect pictures and videos, sort them into boards, and follow other people. It is an installable web app (PWA) built with React, Vite and Supabase.

## What it does

- Email and password accounts, with password reset
- Picture and video pins, stored in Supabase Storage. Pictures are resized in the browser, which also removes location data
- Public and secret boards
- Search across pins, tags and people
- Likes, comments, follows and an activity list
- Installs on phones and computers, and opens offline

## Run it locally

Needs Node 22 or later.

```sh
npm install
cp .env.example .env.local   # fill in your Supabase project URL and publishable key
npm run dev
```

## Backend

The whole backend is in `supabase/migrations`. To set up another project, run `supabase link`, then `supabase db push`.

| Table | Holds |
| --- | --- |
| `profiles` | One row per account, created by a trigger on sign-up |
| `pins` | Title, link, tags, media paths and counters |
| `boards`, `board_pins` | Collections and what is in them |
| `likes`, `comments`, `follows` | Social activity |
| `notifications` | Written by triggers only |

Every table uses row level security. Counters and ownership columns can't be written through the API. Files are stored under `<user id>/` in the `media` (50 MB) and `avatars` (2 MB) buckets, and people can only write to their own folder.

### Auth settings

These live in the Supabase dashboard, not in the migrations:

- **Authentication > URL Configuration**: set the Site URL to the live address, and add `<live address>/**` to the redirect URLs.
- **Authentication > Emails > SMTP**: add your own email provider. Supabase's built-in one only emails members of your Supabase organisation.

## Deployment

Vercel builds and publishes every push to `main`. It needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

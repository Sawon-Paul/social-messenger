# Putting ConnectHub online

1. Set up Supabase as described in the [README](README.md).
2. In Vercel, import this repository.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the project's environment variables, then deploy.
4. In Supabase's sign-in settings, set the site address to your Vercel address, and add the same address followed by `/auth/callback` to the redirect addresses.

The app doesn't need the Supabase service role key. Don't add it.

Any host that runs Next.js works too: `npm run build`, then `npm start`. The two variables must be set before the build.

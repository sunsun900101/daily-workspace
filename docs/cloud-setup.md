# Hosting and private pages

The site remains plain HTML, CSS, and JavaScript. Run `python3 scripts/serve.py` for local development; run `python3 scripts/build.py` to produce the public `dist/` artifact. GitHub Actions tests and deploys `main` to GitHub Pages. Select **GitHub Actions** in the repository's Pages settings.

The browser client is Supabase JS 2.120.0, self-hosted under `vendor/supabase/`. Its license, source archive, and verified checksum are recorded alongside the bundle.

## Supabase project

1. Create a free project and apply `supabase/migrations/202612130001_workspace.sql`. The Daily Workspace project is `pngnyoexcbxwdnycsclp` in Tokyo (`ap-northeast-1`). The migration was applied and `supabase/tests/rls.sql` passed on 2026-12-13; the test transaction rolled back all temporary users and pages.
2. Set the project URL and **publishable** key in `scripts/config.js`. These values are public. Secret keys, service-role keys, database passwords, and Google client secrets must never enter the repository or browser bundle.
3. Enable Google in Authentication → Sign In / Providers. Store the Google Web application's client ID and secret there. Set `enabled: true` in `scripts/config.js` only when this setup is complete.
4. Set the Auth Site URL to `https://sunsun900101.github.io/daily-workspace/index.html`.
5. Add these exact Auth redirect URLs:
   - `https://sunsun900101.github.io/daily-workspace/index.html`
   - `http://127.0.0.1:5173/index.html`
   - `http://localhost:5173/index.html`

## Google OAuth client

Use a Web application client in Google Cloud project `daily-workspace-sunsun900101`, with only the standard `openid`, email, and profile scopes. Add origins `https://sunsun900101.github.io`, `http://localhost:5173`, and `http://127.0.0.1:5173`. Add `https://pngnyoexcbxwdnycsclp.supabase.co/auth/v1/callback` as the authorized redirect URI. The Google client secret belongs only in Supabase's provider settings.

The preview starts with an External / Testing audience. Google exempts sign-in requests using only `openid`, email and profile from the test-user allowlist and seven-day authorization expiry; see [Manage App Audience](https://support.google.com/cloud/answer/15549945?hl=en). Adding other scopes changes those requirements. Do not enable Gmail or Google Calendar access for this application.

The app uses PKCE and exchanges the callback query code before rendering account data. Codes and OAuth error parameters are removed from the address bar. No authentication tokens are placed in the app's hash routes.

## Data behavior

- Guest data stays at the original `daily-workspace.v1` browser storage key.
- Signed-in pages live in `public.workspace_days`, keyed by authenticated user and date. RLS restricts all access to the owner. The save function also checks the owner to prevent an account switch from redirecting a pending write.
- The browser keeps an account- and project-specific outbox. Writes debounce for 650 ms, retry on reconnection, and use stable IDs to survive a lost response or reload.
- Concurrent changes to the same date are rejected instead of silently overwritten. Account offers a JSON backup and an explicit choice to load the cloud copy.
- Account's **Sync now** refreshes other devices' changes. A new signed-in session also loads the latest cloud pages. This version does not use realtime subscriptions.
- **Import guest pages** only inserts dates missing from the cloud. It preserves existing cloud dates and the original guest copy. Nothing is imported automatically.
- Signing out returns to the separate guest workspace. Unsynced account data remains scoped to that account so it can retry on the next sign-in. Clearing browser data removes that local backup.

## Verification before enabling login

Run `node --test tests/*.test.js`, then verify the deployed callback, sign-in/out, a reload after saving, a second device, and RLS isolation with two test accounts. An unconfigured frontend keeps Google sign-in disabled and guest mode usable. Mock repository tests are not proof that the live database policies have been applied.

Official references: [Google login](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

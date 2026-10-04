- [x] Set Vercel env per scope: matching Supabase URLs/keys and `VITE_APP_ORIGIN`,
      `ADMIN_EMAILS`, random `CRON_SECRET`; optional `SENTRY_DSN`/`VITE_SENTRY_DSN`.
      `ADMIN_EMAILS` is configured with `bramtops@outlook.com` in Production, Preview, and Development,
      and `bramtops@outlook.com` is safeguarded as main admin in code and live database.
- [x] Apply Supabase Auth mail settings separately from local config: preserve
      `https://eppic.webnetics.nl/`, allow its exact `/auth/callback`, disable public
      sign-up, and retain eight-digit OTPs. Local config still uses localhost/six digits.
- [x] Configure Resend SMTP and server-only Vercel invitation mail credentials.
      Sender: `no-reply@eppic.webnetics.nl`. Apply bilingual magic-link template;
      Resend API and Supabase SMTP accepted test emails to `bramtops@outlook.com`.
- [ ] Confirm inbox delivery and both sign-in link/code behavior in a real mailbox.
- [ ] Confirm private 10 MiB WebP bucket configuration, production domain and Auth callbacks.
- [x] Run `npm run verify:production-config` in the Vercel production build;
      mail release passed 38 tests and was promoted to `https://eppic.webnetics.nl`.
- [ ] Test camera/library and HEIC on physical iOS/Android phones and a projected display.
- [ ] Run the authenticated daily cleanup in the deployed environment and monitor failures.
      Access ends at the assigned deadline; successful daily cleanup can remove data
      up to 24 hours later. Signed photo URLs expire within one hour.

# Atlas CertOps

Certificate lifecycle operations for MSPs and lean infrastructure teams. Atlas tracks the last mile after issuance: every place a certificate is deployed, who owns each step, vendor handoffs, and whether the renewed certificate was validated. It never issues certificates or stores private keys.

## Operating modes

- `/demo` is a public sales workspace with fictional data held in browser memory. It resets on refresh and never touches Supabase. A panel at the bottom of the demo dashboard shows read-only TLS metadata for a curated list of public sites.
- `/app` is the signed-in production workspace. It loads only rows that Row Level Security lets the user see, and shows a real error instead of falling back to demo data.
- `/login`, `/signup`, `/forgot-password` and `/reset-password` use Supabase Auth. `/onboarding` creates a new organization with the signed-in user as Owner.

## What it does

- Certificate inventory with customers and environments, CSV import and export
- Deployment targets, runbooks and vendor handoffs per certificate
- Renewals generated from deployment targets: a deploy task and a validation task per target
- Validation tasks take an explicit Passed or Failed result and unlock only after their deployment is done
- A renewal closes only when every task is done and every validation passed, and closing records the renewed certificate's expiry (plus serial and fingerprint, optional)
- Daily expiry email digest and in-app notification (`expiry-digest` Edge Function)
- Owner invites teammates as Admin, Operator or Viewer (`invite-member` Edge Function)
- Audit trail of changes, exportable as CSV

## Architecture

One React 19, Vite and TypeScript app. Pages use a shared `DataState` interface with two providers: `DemoDataProvider` (in memory) and `SupabaseDataProvider` (Supabase). Supabase queries live in `src/services/supabaseData.ts`.

Supabase Postgres is the source of truth. RLS is the security boundary; the UI only hides what a role can't do. Rules that must hold no matter which client calls them are enforced in the database:

- Only `complete_renewal()` can mark a renewal completed (trigger `guard_workflow_completion`).
- A task can't be completed before the tasks it depends on, and a validation task can't be completed without a passed result (trigger `guard_task_completion`).
- A certificate can have only one active renewal (partial unique index).
- Audit rows must name the signed-in user as the actor.

## Local development

Requires Node.js 20+ and pnpm 9+.

```bash
pnpm install
pnpm dev        # http://localhost:5173/demo
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## Supabase setup

1. Create a Supabase project. Use a paid plan for production: Free projects pause after a period of inactivity.
2. Apply migrations in order:

   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

3. Auth settings:
   - **URL configuration:** set the Site URL to your app's URL, and allow redirects to `https://YOUR_APP_HOST/app` and `https://YOUR_APP_HOST/reset-password` (plus the localhost equivalents).
   - **SMTP:** set a custom SMTP provider (for example Resend). The built-in sender is rate-limited and not meant for production, and password resets and invites depend on it.
   - **Leaked-password protection:** turn it on.
4. Copy `.env.example` to `.env.local` and fill it in. Only the publishable key goes in frontend config. Never put a secret key, `service_role` key or database password in a `VITE_` variable.

## Edge Functions

```bash
supabase functions deploy invite-member
supabase functions deploy expiry-digest --no-verify-jwt
supabase secrets set PUBLIC_APP_URL=https://YOUR_APP_HOST \
  DIGEST_FROM="Atlas CertOps <alerts@YOUR_DOMAIN>" \
  RESEND_API_KEY=re_...
```

`expiry-digest` takes no caller secret. It sends each organization at most one digest per UTC day, so extra calls are harmless. Schedule it once a day with pg_cron and pg_net (Integrations → Cron in the dashboard, or SQL): an HTTP POST to `https://YOUR_PROJECT.supabase.co/functions/v1/expiry-digest` at a time such as `0 15 * * *` (15:00 UTC, 7:00 Pacific).

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | For `/app` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | For `/app` | Browser-safe publishable key |
| `VITE_PUBLIC_APP_URL` | Yes | Canonical app URL |
| `VITE_SUPPORT_EMAIL` | Yes | Support address shown in the app (use the company address, not a personal one) |
| `VITE_PLAN_PRICE` | When selling | Price text on the landing page, e.g. `$X per year`. Leave unset until checkout is live |
| `VITE_PLAN_CERTIFICATE_LIMIT` | No | Certificate cap shown on the landing page (default 250) |
| `VITE_DOCUMENTATION_URL` | No | External docs link; defaults to the built-in `/docs` page |
| `VITE_DEMO_INSPECTION_URL` | Static hosts only | Separately hosted demo TLS endpoint; defaults to `/api/demo-certificates` |

## Demo TLS metadata endpoint

`api/demo-certificates.ts` (Vercel serverless) inspects only a hardcoded hostname allowlist on port 443. It rejects private or reserved addresses, pins the validated IP while keeping SNI, and returns public certificate metadata only. Don't widen the allowlist without reviewing DNS and egress risk.

## Not included yet

- Billing. Add Stripe Checkout and the customer portal before taking payment.
- Terms of Service, Privacy Policy and refund policy are placeholders. They need legal review before launch.
- Plan limits in `plan_limits` are not enforced.

See [SECURITY.md](SECURITY.md) for the security model.

# Security model

Atlas CertOps stores certificate metadata only. The schema has no fields for private keys, passwords or secret values.

## Boundaries

- **Identity:** Supabase Auth. Each user belongs to one organization with one role: Owner, Admin, Operator or Viewer.
- **Tenancy:** every operational table carries `organization_id`, composite foreign keys prevent cross-tenant references, and RLS is enabled on every table. RLS is the boundary; the UI only hides actions a role can't take.
- **Roles:** Owners and Admins manage inventory. Operators run renewals, deployments and validations. Viewers read only. Only Owners manage memberships and invite teammates.
- **Renewal integrity:** database triggers, not the UI, enforce that renewals close only through `complete_renewal()`, tasks complete in dependency order, and validations pass before closure.
- **Audit:** clients can insert audit rows only as themselves, and no client policy allows updating or deleting them.
- **Server-side code:** `invite-member` checks that the caller is the organization's Owner before using the service-role key. `expiry-digest` takes no caller input and sends each organization at most one digest per day, so an extra call can't send a second email.
- **Demo:** `/demo` never calls Supabase. Its public TLS lookup is limited to a hardcoded allowlist and rejects private addresses.

## Keys

Only `VITE_SUPABASE_URL` and the publishable key reach the browser. The service-role key and the email API key live only in Supabase function secrets.

## Reporting a vulnerability

Email the address in `VITE_SUPPORT_EMAIL` with "Security" in the subject. Please don't open a public issue.

## Before launch

Run a two-user, two-organization RLS test against a staging project for every role.

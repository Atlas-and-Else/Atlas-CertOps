// Owner-only teammate invite. Sends a Supabase Auth invite email and adds the membership.
// Secrets used (set automatically by Supabase): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Optional: PUBLIC_APP_URL (e.g. https://certops.atlasandelse.com) for the invite link's landing page.
import { createClient } from 'npm:@supabase/supabase-js@2'

const roles = new Set(['admin', 'operator', 'viewer'])
const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('PUBLIC_APP_URL') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return reply(405, { error: 'Method not allowed.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: request.headers.get('Authorization') ?? '' } },
  })
  const { data: auth } = await caller.auth.getUser()
  if (!auth.user) return reply(401, { error: 'Sign in again to invite teammates.' })

  const input = await request.json().catch(() => null)
  const organizationId = typeof input?.organizationId === 'string' ? input.organizationId : ''
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
  const role = typeof input?.role === 'string' ? input.role : ''
  if (!organizationId || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !roles.has(role))
    return reply(400, { error: 'Enter a valid email address and role.' })

  // Authorization runs as the caller, so RLS decides whether they are this organization's Owner.
  const { data: isOwner, error: roleError } = await caller.rpc('has_org_permission', {
    target_org: organizationId,
    allowed_roles: ['owner'],
  })
  if (roleError) return reply(500, { error: 'Unable to verify your role.' })
  if (!isOwner) return reply(403, { error: 'Only the workspace Owner can invite teammates.' })

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const appUrl = (Deno.env.get('PUBLIC_APP_URL') ?? new URL(request.headers.get('origin') ?? url).origin).replace(
    /\/$/,
    '',
  )
  const invited = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${appUrl}/reset-password` })
  if (invited.error || !invited.data.user) {
    const exists = /already|registered|exists/i.test(invited.error?.message ?? '')
    return reply(exists ? 409 : 500, {
      error: exists
        ? 'That email already has an Atlas account. Each account can belong to one workspace.'
        : 'Unable to send the invitation. Try again shortly.',
    })
  }

  const { error: memberError } = await admin.from('organization_members').insert({
    organization_id: organizationId,
    user_id: invited.data.user.id,
    role,
    display_name: email,
  })
  if (memberError) return reply(500, { error: 'The invite was sent but the membership could not be created.' })

  await admin.from('audit_events').insert({
    organization_id: organizationId,
    actor_user_id: auth.user.id,
    action: 'member.invited',
    entity_type: 'organization_member',
    entity_id: invited.data.user.id,
    metadata: { email, role },
  })
  return reply(200, { ok: true })
})

// Daily expiry digest. For each organization, emails Owners, Admins and Operators a list of
// certificates that are expired or inside the organization's warning window, and adds an
// in-app notification. Runs once a day from pg_cron (see README).
//
// No caller secret: each organization gets at most one digest per UTC day (recorded in
// notifications.trigger_key), so an extra call can't send anyone a second email.
//
// Secrets: RESEND_API_KEY, DIGEST_FROM (e.g. "Atlas CertOps <alerts@atlasandelse.com>"),
// PUBLIC_APP_URL. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2'

const DAY = 86_400_000
const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const resendKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('DIGEST_FROM')
  const appUrl = (Deno.env.get('PUBLIC_APP_URL') ?? '').replace(/\/$/, '')
  if (!resendKey || !from || !appUrl) return new Response('Email is not configured.', { status: 500 })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: organizations, error } = await db
    .from('organizations')
    .select('id, name, expiration_warning_days, expiration_critical_days')
  if (error) return new Response(error.message, { status: 500 })

  const digestKey = `digest:${new Date().toISOString().slice(0, 10)}`
  let sent = 0
  const failures: string[] = []
  for (const organization of organizations ?? []) {
    const { count: alreadySent } = await db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', organization.id)
      .eq('trigger_key', digestKey)
    if (alreadySent) continue

    const horizon = new Date(Date.now() + organization.expiration_warning_days * DAY).toISOString()
    const { data: certificates } = await db
      .from('certificates')
      .select('common_name, expires_at')
      .eq('organization_id', organization.id)
      .lte('expires_at', horizon)
      .order('expires_at')
    if (!certificates?.length) continue

    const { data: members } = await db
      .from('organization_members')
      .select('user_id')
      .eq('organization_id', organization.id)
      .in('role', ['owner', 'admin', 'operator'])
    const recipients: string[] = []
    for (const member of members ?? []) {
      const { data } = await db.auth.admin.getUserById(member.user_id)
      if (data.user?.email) recipients.push(data.user.email)
    }
    if (!recipients.length) continue

    const lines = certificates.map((certificate) => {
      const days = Math.ceil((new Date(certificate.expires_at).getTime() - Date.now()) / DAY)
      const label = days < 0 ? `expired ${-days} day(s) ago` : `expires in ${days} day(s)`
      return { name: certificate.common_name as string, label, urgent: days <= organization.expiration_critical_days }
    })
    const expired = lines.filter((line) => line.label.startsWith('expired')).length
    const subject = expired
      ? `${expired} expired, ${lines.length - expired} expiring: ${organization.name}`
      : `${lines.length} certificate(s) expiring soon: ${organization.name}`
    const html = `<p>Certificates in <strong>${escape(organization.name)}</strong> that need attention:</p><ul>${lines
      .map(
        (line) =>
          `<li>${line.urgent ? '<strong>' : ''}${escape(line.name)}: ${line.label}${line.urgent ? '</strong>' : ''}</li>`,
      )
      .join('')}</ul><p><a href="${appUrl}/app/certificates">Open Atlas CertOps</a></p>`

    // Claim today's digest first so a concurrent or repeated call can't send it twice.
    const { data: claim, error: claimError } = await db
      .from('notifications')
      .insert({
        organization_id: organization.id,
        user_id: null,
        title: subject,
        message: lines.map((line) => `${line.name}: ${line.label}`).join('\n'),
        severity: expired ? 'critical' : 'warning',
        trigger_key: digestKey,
      })
      .select('id')
      .single()
    if (claimError || !claim) {
      failures.push(organization.id)
      continue
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: recipients, subject, html }),
    })
    if (!response.ok) {
      // Release the claim so the next run retries this organization.
      await db.from('notifications').delete().eq('id', claim.id)
      failures.push(organization.id)
      continue
    }
    sent++
  }
  return new Response(JSON.stringify({ sent, failed: failures.length }), {
    status: failures.length ? 500 : 200,
    headers: { 'Content-Type': 'application/json' },
  })
})

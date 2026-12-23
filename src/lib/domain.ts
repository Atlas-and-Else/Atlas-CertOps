import type { Certificate, CertificateStatus, RenewalTask, Role, ValidationCheck } from '../types'

export const daysUntil = (date: string, now = new Date()): number =>
  Math.ceil((new Date(date).getTime() - now.getTime()) / 86_400_000)

export function expirationStatus(expiresAt: string, now = new Date()): CertificateStatus {
  const days = daysUntil(expiresAt, now)
  if (new Date(expiresAt).getTime() <= now.getTime()) return 'Expired'
  if (days <= 7) return 'Critical'
  if (days <= 30) return 'Expiring Soon'
  return 'Healthy'
}

export function certificateStatus(certificate: Certificate): CertificateStatus {
  return certificate.statusOverride ?? expirationStatus(certificate.expiresAt)
}

const grants: Record<Role, readonly string[]> = {
  owner: ['read', 'operate', 'manage', 'members', 'billing'],
  admin: ['read', 'operate', 'manage', 'members'],
  operator: ['read', 'operate'],
  viewer: ['read'],
}
export const can = (role: Role, permission: 'read' | 'operate' | 'manage' | 'members' | 'billing') =>
  grants[role].includes(permission)

export const canCompleteRenewal = (tasks: RenewalTask[]): boolean =>
  tasks.some((task) => task.type === 'Deployment' || task.type === 'Vendor Handoff') &&
  tasks.some((task) => task.type === 'Validation') &&
  tasks.every(
    (task) => task.status === 'Completed' && (task.type !== 'Validation' || task.validationResult === 'Passed'),
  )

export const progressForTasks = (tasks: RenewalTask[]): number =>
  tasks.length ? Math.round((tasks.filter((task) => task.status === 'Completed').length / tasks.length) * 100) : 0

// datetime-local inputs use local time; slicing an ISO UTC string shifts the saved instant.
export function toLocalDateTime(date: string) {
  const timestamp = new Date(date)
  return new Date(timestamp.getTime() - timestamp.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(date))

/** The latest result for each target is what needs action, not historical failed attempts. */
export function latestValidationResults(checks: ValidationCheck[]) {
  const latest = new Map<string, ValidationCheck>()
  for (const check of [...checks].sort((a,b) => new Date(b.checkedAt).getTime() - new Date(a.checkedAt).getTime())) {
    const key = check.deploymentId || check.certificateId
    if (!latest.has(key)) latest.set(key, check)
  }
  return [...latest.values()]
}

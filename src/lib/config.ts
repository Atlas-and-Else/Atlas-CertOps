export const publicAppUrl =
  (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined)?.replace(/\/$/, '') ?? window.location.origin
export const supportEmail = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || ''
const configuredDocumentationUrl = (import.meta.env.VITE_DOCUMENTATION_URL as string | undefined)?.trim()
export const documentationUrl =
  configuredDocumentationUrl && configuredDocumentationUrl !== '/security' ? configuredDocumentationUrl : '/docs'

export function supportHref(subject: string) {
  return supportEmail ? `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}` : '/contact'
}

/** Single paid plan shown on the landing page. Leave VITE_PLAN_PRICE unset until checkout is live. */
export const planPrice = (import.meta.env.VITE_PLAN_PRICE as string | undefined)?.trim() || ''
export const planCertificateLimit = (import.meta.env.VITE_PLAN_CERTIFICATE_LIMIT as string | undefined)?.trim() || '250'

// Parses a certificate inventory CSV. Accepts the same headers as the inventory export,
// so an exported file can be edited and imported back. Only "Common name", "Customer"
// and "Expires" are required; unknown columns are ignored.

export interface ImportedCertificateRow {
  commonName: string
  sanNames: string[]
  customerName: string
  environment: string
  issuer: string
  certificateAuthority: string
  expiresAt: string
  ownerTeam: string
  renewalMethod: string
}

export interface CertificateImportResult {
  rows: ImportedCertificateRow[]
  errors: string[]
}

export const MAX_IMPORT_ROWS = 1000

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < input.length; index++) {
    const char = input[index]
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"'
        index++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''))
}

const normalize = (header: string) =>
  header
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')

const columns = {
  commonName: ['commonname', 'cn', 'domain', 'hostname'],
  sanNames: ['sans', 'san', 'sannames', 'subjectalternativenames'],
  customerName: ['customer', 'client'],
  environment: ['environment', 'env'],
  issuer: ['issuer'],
  certificateAuthority: ['certificateauthority', 'ca'],
  expiresAt: ['expires', 'expiresat', 'expiration', 'expirationdate', 'notafter'],
  ownerTeam: ['ownerteam', 'team'],
  renewalMethod: ['renewalmethod'],
} as const

export function parseCertificateCsv(text: string): CertificateImportResult {
  const [header, ...body] = parseCsv(text)
  if (!header) return { rows: [], errors: ['The file is empty.'] }
  const positions = new Map(header.map((name, index) => [normalize(name), index]))
  const find = (aliases: readonly string[]) =>
    aliases.map((alias) => positions.get(alias)).find((index) => index !== undefined)
  const index = Object.fromEntries(Object.entries(columns).map(([key, aliases]) => [key, find(aliases)])) as Record<
    keyof typeof columns,
    number | undefined
  >
  const missing = (['commonName', 'customerName', 'expiresAt'] as const).filter((key) => index[key] === undefined)
  if (missing.length)
    return {
      rows: [],
      errors: [
        `Missing required column(s): ${missing.map((key) => columns[key][0]).join(', ')}. Use the export headers.`,
      ],
    }
  if (body.length > MAX_IMPORT_ROWS)
    return { rows: [], errors: [`Import up to ${MAX_IMPORT_ROWS} rows at a time (this file has ${body.length}).`] }

  const rows: ImportedCertificateRow[] = []
  const errors: string[] = []
  body.forEach((cells, rowIndex) => {
    const line = rowIndex + 2
    const value = (key: keyof typeof columns) => (index[key] === undefined ? '' : (cells[index[key]!] ?? '').trim())
    const commonName = value('commonName')
    const customerName = value('customerName')
    const expires = new Date(value('expiresAt'))
    if (!commonName) return errors.push(`Row ${line}: common name is empty.`)
    if (!customerName) return errors.push(`Row ${line}: customer is empty.`)
    if (Number.isNaN(expires.getTime())) return errors.push(`Row ${line}: "${value('expiresAt')}" is not a date.`)
    rows.push({
      commonName,
      sanNames: value('sanNames')
        .split(/[;|]/)
        .map((name) => name.trim())
        .filter(Boolean),
      customerName,
      environment: value('environment'),
      issuer: value('issuer'),
      certificateAuthority: value('certificateAuthority'),
      expiresAt: expires.toISOString(),
      ownerTeam: value('ownerTeam'),
      renewalMethod: value('renewalMethod') || 'Manual',
    })
  })
  return { rows, errors }
}

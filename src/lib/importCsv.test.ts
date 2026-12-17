import { describe, expect, it } from 'vitest'
import { demoData } from '../data/demo'
import { certificateInventoryCsv } from './export'
import { parseCertificateCsv, parseCsv } from './importCsv'

describe('certificate CSV import', () => {
  it('parses quoted cells, escaped quotes and CRLF line endings', () => {
    expect(parseCsv('a,"b, c","d ""e"""\r\n1,2,3\r\n')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['1', '2', '3'],
    ])
  })

  it('round-trips the inventory export', () => {
    const exported = certificateInventoryCsv(demoData.certificates, demoData.customers, demoData.deployments)
    const result = parseCertificateCsv(exported)
    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(demoData.certificates.length)
    expect(result.rows[0].commonName).toBe(demoData.certificates[0].commonName)
  })

  it('accepts a minimal file and reports bad rows by line number', () => {
    const result = parseCertificateCsv(
      'Common name,Customer,Expires\nvpn.example,Acme,2027-03-01\n,Acme,2027-03-01\nx.example,Acme,soon',
    )
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].renewalMethod).toBe('Manual')
    expect(result.errors).toEqual(['Row 3: common name is empty.', 'Row 4: "soon" is not a date.'])
  })

  it('rejects files without the required columns', () => {
    expect(parseCertificateCsv('Name,Date\nx,2027-01-01').errors[0]).toMatch(/Missing required column/)
  })
})

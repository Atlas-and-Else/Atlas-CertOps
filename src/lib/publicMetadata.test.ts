import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('public metadata', () => {
  it('uses the canonical production URL and contains no stale preview hostname', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('<link rel="canonical" href="https://app.atlasandelse.com/"')
    expect(html).toContain('<meta property="og:url" content="https://app.atlasandelse.com/"')
    expect(html).not.toContain('atlas-else.pplx.app')
  })
})

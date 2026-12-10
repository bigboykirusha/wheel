import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { CAMPAIGN_BACKDROPS, backdropPath, findBackdrop } from '../../shared/constants/campaign-art'
import { CURATED_PRESETS } from '../../shared/constants/presets'

it('ships complete, distinct background collections with thumbnails', () => {
  const paths = new Set<string>()
  for (const preset of CURATED_PRESETS) {
    const collection = CAMPAIGN_BACKDROPS[preset.id]
    expect(collection).toHaveLength(4)
    for (const item of collection) {
      const path = backdropPath(item.id)
      expect(paths.has(path)).toBe(false)
      paths.add(path)
      expect(findBackdrop(path)).toMatchObject({ ...item, preset: preset.id, tone: preset.tone })
      expect(existsSync(join('public', path))).toBe(true)
      expect(existsSync(join('public', backdropPath(item.id, true)))).toBe(true)
    }
  }
})

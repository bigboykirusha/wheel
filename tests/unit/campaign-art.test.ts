import { campaignChanges } from '../../shared/domain/campaign-changes'
import {
  buildStarterSectors,
  campaignEditorPayloadSchema,
  defaultFormFields,
} from '../../shared/schemas/campaign'
import { paintSectors, selectedPalette, wheelPalettes } from '../../app/utils/wheelPalette'
import { evaluateContrast, pickAccessibleInk } from '../../shared/domain/wcag'
import { sectorSwatch, FEATURED_SECTOR } from '../../shared/domain/wheel'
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
      if (item.portrait) {
        expect(paths.has(item.portrait)).toBe(false)
        paths.add(item.portrait)
        expect(existsSync(join('public', item.portrait))).toBe(true)
      }
      expect(findBackdrop(path)).toMatchObject({ ...item, preset: preset.id, tone: preset.tone })
      expect(existsSync(join('public', path))).toBe(true)
      expect(existsSync(join('public', backdropPath(item.id, true)))).toBe(true)
    }
  }
})

it('recolours 2–12 sectors without changing stock, draw weights or the bronze highlight', () => {
  for (const count of [2, 5, 6, 12]) {
    const sectors = Array.from({ length: count }, (_, i) => ({
      colorHex: '#FFFFFF',
      weight: i + 1,
      stockCap: i + 2,
      featured: i === 1,
    }))
    const theme = 'new-year-fir'
    for (const palette of wheelPalettes(theme)) {
      paintSectors(sectors, palette.colors)
      expect(selectedPalette(theme, sectors)?.label).toBe(palette.label)
      expect(sectors[1]).toMatchObject({ featured: true, weight: 2, stockCap: 3 })
      expect(sectorSwatch(sectors[1]!)).toBe(FEATURED_SECTOR.swatch)
      for (const color of palette.colors) {
        const ink = pickAccessibleInk(color, '#1F1D1A', '#FAF8F4')
        expect(evaluateContrast(ink, color).passesAA, color).toBe(true)
      }
    }
    sectors[0]!.colorHex = '#FFFDDD'
    expect(selectedPalette(theme, sectors)).toBeUndefined()
  }
})

it('shows one visual change but keeps real prize edits in the publication summary', () => {
  const before = campaignEditorPayloadSchema.parse({
    name: 'Пример акции',
    slug: 'gift-launch',
    appearance: {},
    legal: {},
    result: {},
    form: { fields: defaultFormFields() },
    sectors: buildStarterSectors('brandbook-olive'),
  })
  const after = structuredClone(before)
  after.editRevision = 10
  after.sectors[0]!.issuedCount = 7
  expect(campaignChanges(before, after)).toEqual([])
  after.endsAtDate = '2027-01-09'
  expect(campaignChanges(before, after)).toEqual([
    { label: 'Окончание', from: 'не задано', to: '09.01.2027' },
  ])
  after.endsAtDate = before.endsAtDate
  paintSectors(after.sectors, ['#D0A7B8', '#5A384E'])
  after.appearance.rimStyle = 'sculpted'
  expect(campaignChanges(before, after)).toEqual([{ label: 'Колесо и фон', artwork: true }])
  after.sectors[1]!.stockCap = 6
  after.sectors[1]!.weight = 48
  expect(campaignChanges(before, after)).toEqual([
    { label: 'Колесо и фон', artwork: true },
    expect.objectContaining({
      label: expect.stringMatching(/^Подарок 2/),
      to: expect.stringMatching(/лимит 6 · вес 48/),
    }),
  ])
})

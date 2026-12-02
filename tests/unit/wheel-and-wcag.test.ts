import { describe, expect, it } from 'vitest'
import {
  computeSliceLabelLayout,
  computeTargetRotationDeg,
  cubicBezierY,
  resolveVisibleWheelSectors,
  wrapWedgeLabel,
  type WheelSectorInput,
} from '../../shared/domain/wheel'
import {
  contrastRatio,
  evaluateContrast,
  hasLowAdjacentSeparation,
  pickAccessibleInk,
} from '../../shared/domain/wcag'

const sampleSectors: WheelSectorInput[] = [
  { id: '1', shortLabel: '6 000 ₽', colorHex: '#FFFFFF', weight: 10, stockCap: 1, issuedCount: 1 },
  {
    id: '2',
    shortLabel: '3 000 ₽',
    colorHex: '#7B6F4B',
    weight: 20,
    stockCap: null,
    issuedCount: 5,
  },
  { id: '3', shortLabel: '1 500 ₽', colorHex: '#333333', weight: 30, stockCap: 2, issuedCount: 2 },
]

describe('Wheel geometry & probability invariants (INV-1.3, INV-2.3, AC-WHL-02)', () => {
  it('falls back to MARK_DEPLETED under AUTO_HIDE when only 1 eligible sector remains (AT-10)', () => {
    const visible = resolveVisibleWheelSectors(sampleSectors, 'AUTO_HIDE')
    expect(visible.length).toBe(3)
    expect(visible.find((s) => s.id === '2')?.probabilityPct).toBeCloseTo(100, 4)
    expect(visible.find((s) => s.id === '1')?.isDepleted).toBe(true)
    expect(visible.find((s) => s.id === '1')?.probabilityPct).toBe(0)
  })

  it('hides depleted slices under AUTO_HIDE when >= 2 eligible sectors remain', () => {
    const twoEligible: WheelSectorInput[] = [
      { ...sampleSectors[0]! },
      { ...sampleSectors[1]! },
      { ...sampleSectors[2]!, issuedCount: 0 },
    ]
    const visible = resolveVisibleWheelSectors(twoEligible, 'AUTO_HIDE')
    expect(visible.length).toBe(2)
    expect(visible.some((s) => s.id === '1')).toBe(false)
  })

  it('lands strictly inside [12%, 88%] wedge interior for both 12-o-clock and 3-o-clock pointers', () => {
    for (const pointerDeg of [0, 90]) {
      for (const ratio of [0, 0.15, 0.5, 0.85, 1]) {
        const target = computeTargetRotationDeg({
          currentDeg: 37,
          winIndex: 2,
          sliceCount: 6,
          landingOffsetRatio: ratio,
          pointerDeg,
          fullTurns: 5,
        })
        const sliceDeg = 60
        const localAtPointer = (((pointerDeg - target) % 360) + 360) % 360
        const offsetInWedge = (localAtPointer - 2 * sliceDeg) / sliceDeg
        expect(offsetInWedge).toBeGreaterThanOrEqual(0.149)
        expect(offsetInWedge).toBeLessThanOrEqual(0.851)
      }
    }
  })

  it('keeps six-sector top and bottom labels upright and reads dense wedges toward the center', () => {
    const sixTopRight = computeSliceLabelLayout({
      midDeg: 30,
      sliceCount: 6,
      label: '6 000 ₽',
      sublabel: 'BELLARTI',
      pointerPosition: 'top',
      baseRotationDeg: -30,
    })
    expect(sixTopRight.mode).toBe('tangential')
    expect(sixTopRight.textAnchor).toBe('middle')
    expect(sixTopRight.rotationDeg).toBe(30)
    expect(sixTopRight.sublabel).toBe('BELLARTI')

    const sixBottomLeft = computeSliceLabelLayout({
      midDeg: 210,
      sliceCount: 6,
      label: '3 000 ₽',
      sublabel: 'инъекции',
      pointerPosition: 'top',
      baseRotationDeg: -30,
    })
    expect(sixBottomLeft.rotationDeg).toBe(390) // Upright after the wheel's resting rotation

    const rightSide = computeSliceLabelLayout({ midDeg: 45, sliceCount: 8, label: '6 000 ₽' })
    const leftSide = computeSliceLabelLayout({ midDeg: 225, sliceCount: 8, label: '6 000 ₽' })
    expect(rightSide.textAnchor).toBe('end')
    expect(leftSide.textAnchor).toBe('start')
    expect(leftSide.rotationDeg - rightSide.rotationDeg).toBe(360)

    const wrapped = wrapWedgeLabel('Биоревитализация лица', 13, 2)
    expect(wrapped.length).toBe(2)
    expect(wrapped.every((l) => l.length <= 13)).toBe(true)
  })

  it('evaluates cubic-bezier monotonic easing accurately for rAF tick sync', () => {
    expect(cubicBezierY(0, 0.12, 0.85, 0.18, 1)).toBe(0)
    expect(cubicBezierY(1, 0.12, 0.85, 0.18, 1)).toBe(1)
    const mid = cubicBezierY(0.5, 0.12, 0.85, 0.18, 1)
    expect(mid).toBeGreaterThan(0.75)
    expect(mid).toBeLessThan(0.98)
  })
})

describe('WCAG 2.1 contrast guardrails (docs/product/06)', () => {
  it('flags forbidden brandbook pairings and passes approved ReMe pairings', () => {
    expect(evaluateContrast('#FFFFFF', '#CFB87C').passesAA).toBe(false)
    expect(evaluateContrast('#FFFFFF', '#D6CCA6').passesAA).toBe(false)
    expect(evaluateContrast('#7B6F4B', '#F5EFE7').passesAA).toBe(false)
    expect(evaluateContrast('#FFFFFF', '#7B6F4B').passesAA).toBe(true)
    expect(evaluateContrast('#3B3127', '#F2EBE0').passesAAA).toBe(true)
    expect(hasLowAdjacentSeparation('#D6CCA6', '#CFB87C')).toBe(true)
    expect(contrastRatio('#FAF7F2', '#7B6F4B')).toBeGreaterThan(4.5)
    expect(pickAccessibleInk('#CFB87C')).toBe('#222222')
    expect(pickAccessibleInk('#332D25')).toBe('#FFFFFF')
  })
})

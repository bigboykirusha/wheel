export type WheelTextMode = 'radial' | 'tangential' | 'auto'

export interface WheelSectorInput {
  id: string
  shortLabel: string
  shortSublabel?: string
  fullTitle?: string
  colorHex: string
  textColorHex?: string
  weight: number
  stockCap: number | null
  issuedCount: number
  status?: 'ACTIVE' | 'ARCHIVED'
  icon?: string
}

export interface VisibleWheelSector extends WheelSectorInput {
  isDepleted: boolean
  probabilityPct: number
}

export interface Point2D {
  x: number
  y: number
}

export interface SliceLabelLayout {
  x: number
  y: number
  rotationDeg: number
  textAnchor: 'start' | 'middle' | 'end'
  fontSize: number
  subFontSize: number
  lineHeight: number
  lines: string[]
  sublabel?: string
  mode: 'radial' | 'tangential'
}

/**
 * Converts 12-o'clock clockwise degrees into SVG Cartesian coordinates.
 * 0 deg = top center (12 o'clock), 90 deg = right center (3 o'clock).
 */
export function polarToXY(cx: number, cy: number, radius: number, deg: number): Point2D {
  const rad = (deg * Math.PI) / 180
  return {
    x: cx + radius * Math.sin(rad),
    y: cy - radius * Math.cos(rad),
  }
}

export function isSectorDepleted(
  sector: Pick<WheelSectorInput, 'stockCap' | 'issuedCount'>
): boolean {
  return sector.stockCap !== null && sector.issuedCount >= sector.stockCap
}

export function isSectorEligible(sector: WheelSectorInput): boolean {
  if (sector.status === 'ARCHIVED') return false
  if (!Number.isFinite(sector.weight) || sector.weight < 1) return false
  return !isSectorDepleted(sector)
}

/**
 * Computes visible wheel sectors and normalized probabilities per INV-2.1 & INV-2.3.
 * Under AUTO_HIDE, if hiding depleted sectors would leave fewer than 2 slices (|E| === 1),
 * deterministically falls back to MARK_DEPLETED so the wheel never collapses to 1 slice.
 */
export function resolveVisibleWheelSectors(
  sectors: WheelSectorInput[],
  exhaustedMode: 'MARK_DEPLETED' | 'AUTO_HIDE' = 'MARK_DEPLETED'
): VisibleWheelSector[] {
  const active = sectors.filter((s) => s.status !== 'ARCHIVED')
  const eligible = active.filter(isSectorEligible)
  const totalWeight = eligible.reduce((sum, s) => sum + s.weight, 0)

  const shouldHideDepleted = exhaustedMode === 'AUTO_HIDE' && eligible.length >= 2
  const visible = shouldHideDepleted ? active.filter((s) => !isSectorDepleted(s)) : active

  return visible.map((sector) => {
    const depleted = isSectorDepleted(sector)
    const eligibleForDraw = !depleted && sector.weight >= 1 && totalWeight > 0
    return {
      ...sector,
      isDepleted: depleted,
      probabilityPct: eligibleForDraw ? (sector.weight / totalWeight) * 100 : 0,
    }
  })
}

/**
 * Builds an SVG `<path d>` for a pie sector spanning [startDeg, endDeg] (12-o'clock CW).
 */
export function buildSlicePath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const sweep = endDeg - startDeg
  if (sweep >= 359.99) {
    return `M ${cx} ${cy - radius} A ${radius} ${radius} 0 1 1 ${cx - 0.01} ${cy - radius} Z`
  }
  const start = polarToXY(cx, cy, radius, startDeg)
  const end = polarToXY(cx, cy, radius, endDeg)
  const largeArcFlag = sweep > 180 ? 1 : 0
  return [
    `M ${cx.toFixed(2)} ${cy.toFixed(2)}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ')
}

/**
 * Wraps Cyrillic/Latin short wedge labels into 1..maxLines cleanly.
 */
export function wrapWedgeLabel(text: string, maxCharsPerLine: number, maxLines = 2): string[] {
  const clean = text.trim().replace(/\s+/g, ' ')
  if (!clean) return ['']
  if (clean.length <= maxCharsPerLine || maxLines <= 1) {
    return [
      clean.length > maxCharsPerLine
        ? `${clean.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
        : clean,
    ]
  }

  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''

  for (const word of words) {
    if (!current) {
      if (word.length <= maxCharsPerLine) {
        current = word
      } else {
        lines.push(`${word.slice(0, maxCharsPerLine - 1)}-`)
        current = word.slice(maxCharsPerLine - 1)
      }
      continue
    }

    if (`${current} ${word}`.length <= maxCharsPerLine) {
      current = `${current} ${word}`
    } else {
      lines.push(current)
      current = word
      if (lines.length === maxLines - 1) {
        break
      }
    }
  }

  if (current) lines.push(current)

  const consumedCount = lines.join(' ').replace(/- /g, '').split(' ').length
  if (lines.length === maxLines && words.length > consumedCount) {
    const rest = words.slice(consumedCount).join(' ')
    const last = `${lines[maxLines - 1]} ${rest}`.trim()
    lines[maxLines - 1] =
      last.length > maxCharsPerLine ? `${last.slice(0, Math.max(1, maxCharsPerLine - 1))}…` : last
  } else if (lines.length > maxLines) {
    lines.length = maxLines
  }

  return lines.map((line, idx) => {
    if (idx === maxLines - 1 && line.length > maxCharsPerLine) {
      return `${line.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
    }
    return line
  })
}

/**
 * Computes elevated 2-tier SVG text placement (Nominal + Optional Descriptor).
 * - For 12-o'clock pointers with <=6 slices: tangential upright-at-top layout (reads dead
 *   horizontal under the top pointer with zero sideways tilt and zero post-spin flip snap).
 * - For 3-o'clock pointers with <=6 slices: centered radial corridor (reads 0 deg dead
 *   horizontal pointing into the 3-o'clock pointer, generous clearance from hub & rim).
 * - For >=8 slices: crisp outward-anchored radial layout with 180 deg left-hemisphere flip.
 */
export function computeSliceLabelLayout(params: {
  midDeg: number
  sliceCount: number
  label: string
  sublabel?: string
  baseRotationDeg?: number
  textMode?: WheelTextMode
  pointerPosition?: 'top' | 'right'
  cx?: number
  cy?: number
  outerRadius?: number
  hubRadius?: number
}): SliceLabelLayout {
  const {
    midDeg,
    sliceCount,
    label,
    sublabel,
    baseRotationDeg = 0,
    textMode = 'auto',
    pointerPosition = 'top',
    cx = 250,
    cy = 250,
    outerRadius = 214,
    hubRadius = 46,
  } = params

  const resolvedMode: 'radial' | 'tangential' =
    textMode === 'auto'
      ? sliceCount <= 6 && pointerPosition === 'top'
        ? 'tangential'
        : 'radial'
      : textMode

  const screenMid = (((midDeg + baseRotationDeg) % 360) + 360) % 360

  if (resolvedMode === 'tangential') {
    // 2-tier tangential arc block (monumental nominal + calm descriptor beneath)
    const isWordPrize = !/\d/.test(label) && label.length > 5
    const fontSize = sliceCount <= 3 ? 25 : sliceCount <= 4 ? 23 : isWordPrize ? 18.5 : 22
    const subFontSize = sliceCount <= 4 ? 12 : 10.8
    const maxChars = sliceCount <= 4 ? 14 : 11
    const labelRadius = hubRadius + (outerRadius - hubRadius) * (sublabel ? 0.6 : 0.56)
    const pos = polarToXY(cx, cy, labelRadius, midDeg)
    // Keep tangential labels upright on both halves of the settled wheel.
    const rotationDeg = screenMid > 90 && screenMid < 270 ? midDeg + 180 : midDeg
    const lines = wrapWedgeLabel(label, maxChars, 2)
    return {
      x: pos.x,
      y: pos.y,
      rotationDeg,
      textAnchor: 'middle',
      fontSize,
      subFontSize,
      lineHeight: Math.round(fontSize * 1.15),
      lines,
      sublabel: sublabel ? wrapWedgeLabel(sublabel, 14, 1)[0] : undefined,
      mode: 'tangential',
    }
  }

  // Centered radial corridor for <=6 slices (e.g., 3-o'clock pointer -> 0 deg horizontal at winner)
  if (sliceCount <= 6) {
    const midRadius = hubRadius + (outerRadius - hubRadius) * 0.52
    const pos = polarToXY(cx, cy, midRadius, midDeg)
    const isLeftHemisphere = screenMid >= 180
    const rotationDeg = isLeftHemisphere ? midDeg + 90 : midDeg - 90
    const isWordPrize = !/\d/.test(label) && label.length > 5
    const fontSize = isWordPrize ? 17.5 : 20.5
    const lines = wrapWedgeLabel(label, 11, 1)
    return {
      x: pos.x,
      y: pos.y,
      rotationDeg,
      textAnchor: 'middle',
      fontSize,
      subFontSize: 10.5,
      lineHeight: Math.round(fontSize * 1.15),
      lines,
      sublabel: sublabel ? wrapWedgeLabel(sublabel, 14, 1)[0] : undefined,
      mode: 'radial',
    }
  }

  // Dense 8–12 slice radial layout (outward-anchored with 180 deg left-hemisphere upright flip)
  const fontSize = sliceCount <= 8 ? 16 : sliceCount <= 10 ? 15 : 14
  const maxLines = sliceCount <= 8 ? 2 : 1
  const maxChars = sliceCount <= 8 ? 11 : 12
  const anchorRadius = outerRadius * 0.9
  const pos = polarToXY(cx, cy, anchorRadius, midDeg)
  const isLeftHemisphere = screenMid >= 180
  const rotationDeg = isLeftHemisphere ? midDeg + 90 : midDeg - 90
  const textAnchor = isLeftHemisphere ? 'start' : 'end'
  const lines = wrapWedgeLabel(label, maxChars, maxLines)

  return {
    x: pos.x,
    y: pos.y,
    rotationDeg,
    textAnchor,
    fontSize,
    subFontSize: 9.5,
    lineHeight: Math.round(fontSize * 1.18),
    lines,
    mode: 'radial',
  }
}

/**
 * Computes exact final clockwise rotation so the pointer lands strictly inside
 * [12%, 88%] (clamped to [0.15, 0.85]) of the winning sector (INV-1.3).
 * pointerDeg: 0 = 12 o'clock, 90 = 3 o'clock.
 */
export function computeTargetRotationDeg(params: {
  currentDeg: number
  winIndex: number
  sliceCount: number
  landingOffsetRatio?: number
  pointerDeg?: number
  fullTurns?: number
}): number {
  const {
    currentDeg,
    winIndex,
    sliceCount,
    landingOffsetRatio = 0.5,
    pointerDeg = 0,
    fullTurns = 5,
  } = params

  const safeCount = Math.max(1, sliceCount)
  const sliceDeg = 360 / safeCount
  const clampedRatio = Math.min(0.85, Math.max(0.15, landingOffsetRatio))
  const targetLocalDeg = (winIndex + clampedRatio) * sliceDeg
  const desiredMod = (((pointerDeg - targetLocalDeg) % 360) + 360) % 360
  const currentMod = ((currentDeg % 360) + 360) % 360
  const deltaMod = (((desiredMod - currentMod) % 360) + 360) % 360

  return currentDeg + fullTurns * 360 + deltaMod
}

/**
 * Evaluates a CSS cubic-bezier(x1, y1, x2, y2) curve at normalized time u in [0, 1].
 */
export function cubicBezierY(u: number, x1: number, y1: number, x2: number, y2: number): number {
  if (u <= 0) return 0
  if (u >= 1) return 1

  const sampleX = (t: number) =>
    ((1 - 3 * x2 + 3 * x1) * t + (3 * x2 - 6 * x1)) * t * t + 3 * x1 * t
  const sampleY = (t: number) =>
    ((1 - 3 * y2 + 3 * y1) * t + (3 * y2 - 6 * y1)) * t * t + 3 * y1 * t
  const sampleDX = (t: number) =>
    (3 * (1 - 3 * x2 + 3 * x1) * t + 2 * (3 * x2 - 6 * x1)) * t + 3 * x1

  let t = u
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - u
    if (Math.abs(err) < 1e-6) return sampleY(t)
    const dx = sampleDX(t)
    if (Math.abs(dx) < 1e-6) break
    t = Math.min(1, Math.max(0, t - err / dx))
  }

  let lo = 0
  let hi = 1
  t = u
  for (let i = 0; i < 12; i++) {
    const x = sampleX(t)
    if (Math.abs(x - u) < 1e-5) break
    if (x < u) lo = t
    else hi = t
    t = 0.5 * (lo + hi)
  }

  return sampleY(t)
}

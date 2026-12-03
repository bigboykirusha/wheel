<script setup lang="ts">
import {
  buildSlicePath,
  computeSliceLabelLayout,
  polarToXY,
  resolveVisibleWheelSectors,
  type VisibleWheelSector,
  type WheelSectorInput,
  type WheelTextMode,
} from '~~/shared/domain/wheel'
import { pickAccessibleInk } from '~~/shared/domain/wcag'

const props = withDefaults(
  defineProps<{
    sectors: WheelSectorInput[]
    exhaustedMode?: 'MARK_DEPLETED' | 'AUTO_HIDE'
    textMode?: WheelTextMode
    pointerPosition?: 'top' | 'right'
    dividerColor?: string
    dividerWidth?: number
    dividerOpacity?: number
    retainingRingColor?: string
    retainingRingWidth?: number
    retainingRingOpacity?: number
    winningStrokeColor?: string
    hubRadius?: number
    outerRadius?: number
    depletedFill?: string
    depletedInk?: string
    depletedHatchColor?: string
    isDarkRim?: boolean
    selectedSectorId?: string | null
    winningSectorId?: string | null
    interactiveWedges?: boolean
    showXRay?: boolean
    baseRotationDeg?: number
    labelFontFamily?: string
    sublabelFontFamily?: string
  }>(),
  {
    exhaustedMode: 'MARK_DEPLETED',
    textMode: 'auto',
    pointerPosition: 'top',
    dividerColor: '#2B2823',
    dividerWidth: 1.2,
    dividerOpacity: 0.42,
    retainingRingColor: '#2B2823',
    retainingRingWidth: 1.2,
    retainingRingOpacity: 0.42,
    winningStrokeColor: '#5A5037',
    hubRadius: 47,
    outerRadius: 215,
    depletedFill: '#F0EDE6',
    depletedInk: '#59554C',
    depletedHatchColor: '#C5BCB0',
    isDarkRim: false,
    selectedSectorId: null,
    winningSectorId: null,
    interactiveWedges: false,
    showXRay: false,
    baseRotationDeg: 0,
    labelFontFamily: "var(--font-family-display, 'Geologica Variable', sans-serif)",
    sublabelFontFamily: "var(--font-family-ui, 'Golos Text Variable', sans-serif)",
  }
)

const emit = defineEmits<{
  selectSector: [sectorId: string]
}>()

const uid = useId()
const hatchId = `wheel-hatch-${uid}`
const rimShadeId = `wheel-rim-shade-${uid}`
const hubShadowId = `wheel-hub-shade-${uid}`
const winClipId = `wheel-win-clip-${uid}`

const cx = 250
const cy = 250

const visibleSectors = computed<VisibleWheelSector[]>(() =>
  resolveVisibleWheelSectors(props.sectors, props.exhaustedMode)
)

const sliceDeg = computed(() => 360 / Math.max(1, visibleSectors.value.length))

const computedSlices = computed(() => {
  const list = visibleSectors.value
  const step = sliceDeg.value
  return list.map((sector, index) => {
    const startDeg = index * step
    const endDeg = (index + 1) * step
    const midDeg = startDeg + step / 2
    const path = buildSlicePath(cx, cy, props.outerRadius, startDeg, endDeg)
    const fill = sector.isDepleted ? props.depletedFill : sector.colorHex
    const ink = sector.isDepleted
      ? props.depletedInk
      : sector.textColorHex || pickAccessibleInk(sector.colorHex, '#1F1D1A', '#FAF8F4')

    const labelOuterR = props.showXRay ? props.outerRadius * 0.84 : props.outerRadius
    const showSub = !sector.isDepleted && list.length <= 6
    const labelLayout = computeSliceLabelLayout({
      midDeg,
      sliceCount: list.length,
      label: sector.shortLabel,
      sublabel: showSub ? sector.shortSublabel : undefined,
      baseRotationDeg: props.baseRotationDeg,
      textMode: props.textMode,
      pointerPosition: props.pointerPosition,
      cx,
      cy,
      outerRadius: labelOuterR,
      hubRadius: props.hubRadius,
    })

    // Small wheels hide the descriptor (it would render under ~9px) and centre the nominal instead.
    const compactLayout = labelLayout.sublabel
      ? computeSliceLabelLayout({
          midDeg,
          sliceCount: list.length,
          label: sector.shortLabel,
          baseRotationDeg: props.baseRotationDeg,
          textMode: props.textMode,
          pointerPosition: props.pointerPosition,
          cx,
          cy,
          outerRadius: labelOuterR,
          hubRadius: props.hubRadius,
        })
      : null

    const xrayPos = polarToXY(cx, cy, props.outerRadius - 20, midDeg)

    return {
      sector,
      index,
      startDeg,
      endDeg,
      midDeg,
      path,
      fill,
      ink,
      labelLayout,
      compactLayout,
      xrayPos,
      isCompactSlice: list.length >= 8,
    }
  })
})

const highlightedItem = computed(() => {
  const targetId = props.winningSectorId || props.selectedSectorId
  if (!targetId) return null
  return computedSlices.value.find((item) => item.sector.id === targetId) ?? null
})

function handleWedgeClick(sectorId: string) {
  if (!props.interactiveWedges) return
  emit('selectSector', sectorId)
}
</script>

<template>
  <svg
    viewBox="0 0 500 500"
    class="block h-full w-full overflow-visible select-none"
    :aria-hidden="!interactiveWedges"
  >
    <defs>
      <!-- Subtle matte diagonal hatch for exhausted prizes (low opacity so text stays 100% crisp) -->
      <pattern
        :id="hatchId"
        width="9"
        height="9"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line
          x1="0"
          y1="0"
          x2="0"
          y2="9"
          :stroke="depletedHatchColor"
          stroke-width="1"
          stroke-opacity="0.48"
        />
      </pattern>

      <radialGradient :id="rimShadeId" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#1E1914" stop-opacity="0" />
        <stop offset="76%" stop-color="#1E1914" stop-opacity="0" />
        <stop offset="93%" stop-color="#1E1914" stop-opacity="0.06" />
        <stop offset="100%" stop-color="#1E1914" stop-opacity="0.16" />
      </radialGradient>

      <radialGradient :id="hubShadowId" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#1A1510" stop-opacity="0.22" />
        <stop offset="68%" stop-color="#1A1510" stop-opacity="0.14" />
        <stop offset="100%" stop-color="#1A1510" stop-opacity="0" />
      </radialGradient>

      <clipPath v-if="highlightedItem" :id="winClipId">
        <path :d="highlightedItem.path" />
      </clipPath>
    </defs>

    <!-- Sculpted Bezel / Rim Slot -->
    <slot
      name="rim"
      :cx="cx"
      :cy="cy"
      :outer-r="outerRadius"
      :slice-count="visibleSectors.length"
      :slices="computedSlices"
    />

    <!-- Rotating Wedges -->
    <g>
      <g
        v-for="item in computedSlices"
        :key="item.sector.id"
        :role="interactiveWedges ? 'button' : undefined"
        :tabindex="interactiveWedges ? 0 : undefined"
        :aria-label="interactiveWedges ? 'Настроить сектор ' + item.sector.shortLabel : undefined"
        class="transition-opacity duration-300"
        :class="[
          interactiveWedges
            ? 'cursor-pointer focus-visible:opacity-80 [@media(hover:hover)]:hover:opacity-92'
            : '',
          winningSectorId && item.sector.id !== winningSectorId ? 'opacity-40' : '',
        ]"
        @click="handleWedgeClick(item.sector.id)"
        @keydown.enter.prevent="handleWedgeClick(item.sector.id)"
        @keydown.space.prevent="handleWedgeClick(item.sector.id)"
      >
        <path
          :d="item.path"
          :fill="item.fill"
          :stroke="dividerColor"
          :stroke-width="dividerWidth"
          :stroke-opacity="dividerOpacity"
          stroke-linejoin="round"
        />

        <path
          v-if="item.sector.isDepleted"
          :d="item.path"
          :fill="`url(#${hatchId})`"
          pointer-events="none"
        />

        <!-- 2-Tier Active Label OR Non-Overlapping Depleted Treatment -->
        <g
          v-if="item.compactLayout"
          class="wheel-label-compact"
          :transform="`rotate(${item.compactLayout.rotationDeg.toFixed(2)} ${item.compactLayout.x.toFixed(2)} ${item.compactLayout.y.toFixed(2)})`"
          pointer-events="none"
        >
          <text
            :x="item.compactLayout.x"
            :y="item.compactLayout.y"
            :fill="item.ink"
            :text-anchor="item.compactLayout.textAnchor"
            :font-size="item.compactLayout.fontSize"
            :font-family="labelFontFamily"
            font-weight="600"
            :letter-spacing="item.compactLayout.fontSize >= 18 ? '-0.02em' : '0em'"
            style="font-variant-numeric: tabular-nums"
          >
            <tspan
              v-for="(line, lineIdx) in item.compactLayout.lines"
              :key="lineIdx"
              :x="item.compactLayout.x"
              :y="
                item.compactLayout.y +
                (lineIdx - (item.compactLayout.lines.length - 1) / 2) *
                  item.compactLayout.lineHeight +
                item.compactLayout.fontSize * 0.34
              "
            >
              {{ line }}
            </tspan>
          </text>
        </g>

        <g
          :class="item.compactLayout ? 'wheel-label-full' : undefined"
          :transform="`rotate(${item.labelLayout.rotationDeg.toFixed(2)} ${item.labelLayout.x.toFixed(2)} ${item.labelLayout.y.toFixed(2)})`"
          pointer-events="none"
        >
          <text
            :x="item.labelLayout.x"
            :y="item.labelLayout.y"
            :fill="item.ink"
            fill-opacity="1"
            :text-anchor="item.labelLayout.textAnchor"
            :font-size="
              item.sector.isDepleted
                ? Math.max(12, item.labelLayout.fontSize - 3)
                : item.labelLayout.fontSize
            "
            :font-family="labelFontFamily"
            :font-weight="item.sector.isDepleted ? 500 : 600"
            :letter-spacing="item.labelLayout.fontSize >= 18 ? '-0.02em' : '0em'"
            :text-decoration="item.sector.isDepleted ? 'line-through' : undefined"
            style="font-variant-numeric: tabular-nums"
          >
            <tspan
              v-for="(line, lineIdx) in item.labelLayout.lines"
              :key="lineIdx"
              :x="item.labelLayout.x"
              :y="
                item.labelLayout.y +
                (lineIdx - (item.labelLayout.lines.length - 1) / 2) * item.labelLayout.lineHeight +
                (item.sector.isDepleted
                  ? -item.labelLayout.fontSize * 0.16
                  : item.labelLayout.sublabel
                    ? -item.labelLayout.fontSize * 0.08
                    : item.labelLayout.fontSize * 0.34)
              "
            >
              {{ line }}
            </tspan>
          </text>

          <!-- Tier 2 Descriptor (active <=6 slices only, opaque WCAG AA ink) -->
          <text
            v-if="item.labelLayout.sublabel && !item.sector.isDepleted"
            :x="item.labelLayout.x"
            :y="item.labelLayout.y + item.labelLayout.fontSize * 0.78"
            :fill="item.ink"
            fill-opacity="0.92"
            :text-anchor="item.labelLayout.textAnchor"
            :font-size="item.labelLayout.subFontSize"
            :font-family="sublabelFontFamily"
            font-weight="500"
            letter-spacing="0.015em"
          >
            {{ item.labelLayout.sublabel }}
          </text>

          <!-- Crisp Non-Overlapping Depleted Pill (polarity-aware, WCAG AA >= 4.5:1) -->
          <g v-if="item.sector.isDepleted">
            <rect
              :x="item.labelLayout.x - (item.isCompactSlice ? 26 : 36)"
              :y="item.labelLayout.y + item.labelLayout.fontSize * 0.24"
              :width="item.isCompactSlice ? 52 : 72"
              height="18"
              rx="9"
              :fill="isDarkRim ? '#241F1A' : '#FFFFFF'"
              fill-opacity="0.96"
              :stroke="isDarkRim ? '#CFB87C' : '#B9B0A2'"
              stroke-width="1"
            />
            <text
              :x="item.labelLayout.x"
              :y="item.labelLayout.y + item.labelLayout.fontSize * 0.24 + 12.2"
              :fill="isDarkRim ? '#F5EFE4' : '#3E3A33'"
              text-anchor="middle"
              :font-size="item.isCompactSlice ? '8' : '9.5'"
              :font-family="sublabelFontFamily"
              font-weight="700"
              letter-spacing="0.05em"
            >
              {{ item.isCompactSlice ? 'НЕТ' : 'РАЗОБРАН' }}
            </text>
          </g>
        </g>

        <!-- Admin-Only X-Ray % Badge (strictly clear of sector copy) -->
        <g v-if="showXRay" pointer-events="none">
          <rect
            :x="item.xrayPos.x - 19"
            :y="item.xrayPos.y - 10"
            width="38"
            height="20"
            rx="10"
            fill="#18181B"
            fill-opacity="0.92"
            stroke="#FFFFFF"
            stroke-width="1"
          />
          <text
            :x="item.xrayPos.x"
            :y="item.xrayPos.y + 3.5"
            fill="#FFFFFF"
            text-anchor="middle"
            font-size="9.5"
            font-weight="600"
            style="font-variant-numeric: tabular-nums"
          >
            {{ item.sector.isDepleted ? '0%' : `${Math.round(item.sector.probabilityPct)}%` }}
          </text>
        </g>
      </g>
    </g>

    <!-- Matte Physical Depth Layers -->
    <circle
      :cx="cx"
      :cy="cy"
      :r="outerRadius"
      :fill="`url(#${rimShadeId})`"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="cy"
      :r="outerRadius"
      fill="none"
      :stroke="retainingRingColor"
      :stroke-width="retainingRingWidth"
      :stroke-opacity="retainingRingOpacity"
      pointer-events="none"
    />
    <circle
      :cx="cx"
      :cy="cy"
      :r="hubRadius + 16"
      :fill="`url(#${hubShadowId})`"
      pointer-events="none"
    />

    <!-- Clean Inner-Clipped Highlight for Selected / Winning Sector -->
    <path
      v-if="highlightedItem"
      :d="highlightedItem.path"
      :clip-path="`url(#${winClipId})`"
      fill="none"
      :stroke="winningStrokeColor"
      stroke-width="6"
      pointer-events="none"
    />

    <slot
      name="overlay"
      :cx="cx"
      :cy="cy"
      :outer-r="outerRadius"
      :hub-r="hubRadius"
      :slices="computedSlices"
    />
  </svg>
</template>

<style scoped>
/* The full two-tier label is the default; a host layout may switch narrow wheels to the compact one. */
.wheel-label-compact {
  display: none;
}
</style>

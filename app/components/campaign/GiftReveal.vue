<script setup lang="ts">
import GiftPaper from './GiftPaper.vue'
import type { CampaignSectorView, PresetId } from '~~/shared/constants/presets'

const props = defineProps<{
  mechanic: 'envelope' | 'scratch'
  preset: PresetId
  sectors: CampaignSectorView[]
  heldId?: string
  locked: boolean
}>()
const emit = defineEmits<{ start: [] }>()
const prize = shallowRef<CampaignSectorView>()
const shown = computed(() => prize.value ?? props.sectors.find((s) => s.id === props.heldId))
const opened = ref(false)
const armed = ref(false)
const foil = ref<HTMLCanvasElement>()
const cleared = new Set<number>()
let timer: number | undefined
let finish: (() => void) | undefined
let pointer: number | undefined
let previous: { x: number; y: number } | undefined
const scratched = ref(false)

// Draw only the coating. Neither the amount nor the prize is chosen here.
function coat() {
  const canvas = foil.value
  const ctx = canvas?.getContext('2d', { alpha: true })
  if (!canvas || !ctx) return false
  const { width, height } = canvas
  ctx.globalCompositeOperation = 'source-over'
  const gold = ctx.createLinearGradient(0, 0, width, height * 0.8)
  for (const [offset, color] of [
    [0, '#cf9946'],
    [0.19, '#ffe6ad'],
    [0.36, '#ddae62'],
    [0.55, '#ffefbf'],
    [0.71, '#e3bd73'],
    [0.9, '#f6d498'],
    [1, '#bf8536'],
  ] as const)
    gold.addColorStop(offset, color)
  ctx.fillStyle = gold
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = 'rgba(96,57,12,.2)'
  for (let i = -height; i < width + height; i += 8) {
    ctx.beginPath()
    ctx.moveTo(i, 0)
    ctx.bezierCurveTo(i - 150, height * 0.37, i + 37, height * 0.72, i - 118, height)
    ctx.stroke()
  }
  // A fixed grain, painted only once per attempt and independent of the draw.
  for (let i = 1; i <= 9000; i++) {
    ctx.fillStyle = i % 2 ? '#fff7ce72' : '#69451938'
    ctx.fillRect((i * 137.19) % width, (i * i * 31.17) % height, 1.6, 1.6)
  }
  ctx.globalCompositeOperation = 'destination-out'
  cleared.clear()
  ctx.strokeStyle = '#000'
  ctx.lineCap = 'round'
  ctx.lineWidth = 104
  return true
}

function finishReveal() {
  window.clearTimeout(timer)
  const done = finish
  finish = undefined
  armed.value = false
  pointer = undefined
  previous = undefined
  opened.value = true
  done?.()
}

function uncover() {
  if (!armed.value) return
  armed.value = false
  opened.value = true
  window.clearTimeout(timer)
  timer = window.setTimeout(
    finishReveal,
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 480
  )
}

function erase(e: PointerEvent) {
  const canvas = foil.value
  if (!armed.value || !canvas || pointer !== e.pointerId) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return uncover()
  const r = canvas.getBoundingClientRect()
  const x = ((e.clientX - r.left) * canvas.width) / r.width
  const y = ((e.clientY - r.top) * canvas.height) / r.height
  ctx.beginPath()
  ctx.moveTo(previous?.x ?? x, previous?.y ?? y)
  ctx.lineTo(x + 0.01, y)
  ctx.stroke()
  const from = previous ?? { x, y }
  previous = { x, y }
  scratched.value = true
  // Mirror the round brush on a 50 x 16 grid. No GPU reads or double counting.
  const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 16))
  for (let i = 1; i <= steps; i++) {
    const cx = (from.x + ((x - from.x) * i) / steps) / 16
    const cy = (from.y + ((y - from.y) * i) / steps) / 16
    for (let row = Math.max(0, Math.floor(cy) - 3); row <= Math.min(15, cy + 3); row++)
      for (let col = Math.max(0, Math.floor(cx) - 3); col <= Math.min(49, cx + 3); col++)
        if ((col + 0.5 - cx) ** 2 + (row + 0.5 - cy) ** 2 <= (ctx.lineWidth / 32) ** 2)
          cleared.add(50 * row + col)
  }
  if (cleared.size >= 50 * 16 * 0.35) uncover()
}

function startStroke(e: PointerEvent) {
  if (!armed.value || !e.isPrimary || e.button !== 0) return
  pointer = e.pointerId
  previous = undefined
  foil.value?.setPointerCapture(pointer)
  erase(e)
}

function reveal(index: number, done: () => void) {
  opened.value = false
  if (!document.hidden && props.heldId && props.mechanic === 'envelope') {
    // Close the first letter before lifting a fresh flap for the second attempt.
    prize.value = undefined
    finish = done
    timer = window.setTimeout(() => show(index, done), 120)
    return
  }
  show(index, done)
}

function show(index: number, done: () => void) {
  prize.value = props.sectors[index]
  finish = done
  if (document.hidden) return finishReveal()
  if (props.mechanic === 'envelope') {
    opened.value = true
    timer = window.setTimeout(
      finishReveal,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1550
    )
    return
  }
  if (!coat()) return finishReveal()
  scratched.value = false
  armed.value = true
  // The visitor can always skip. Never leave a successful issue stuck in an animation.
  timer = window.setTimeout(finishReveal, 30000)
}

function onVisibility() {
  if (document.hidden && finish) finishReveal()
}
watch(
  () => props.heldId,
  (id) => {
    if (!finish) {
      prize.value = undefined
      opened.value = !!id
    }
  },
  { immediate: true }
)
onMounted(() => document.addEventListener('visibilitychange', onVisibility))
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisibility)
})
defineExpose({ spinTo: reveal, uncover })
</script>

<template>
  <div class="reveal" :data-mechanic="mechanic" :class="{ armed, opened }">
    <GiftPaper :mechanic="mechanic" :preset="preset" :open="opened || armed">
      <strong
        v-if="shown"
        aria-hidden="true"
        class="amount reme-display"
        :class="{ long: shown.shortLabel.length > 9 }"
        >{{ shown.shortLabel }}</strong
      >
      <template v-if="mechanic === 'scratch'">
        <canvas
          ref="foil"
          aria-hidden="true"
          width="800"
          height="256"
          @pointerdown="startStroke"
          @pointermove="erase"
          @lostpointercapture="pointer = undefined"
        />
        <span v-if="!opened && !scratched" aria-hidden="true" class="hint">
          <template v-if="armed">Сотрите здесь</template>
          <template v-else>Ваш подарок</template>
        </span>
      </template>
    </GiftPaper>
    <button
      v-if="!locked && !shown"
      type="button"
      class="open-paper"
      :aria-label="mechanic === 'envelope' ? 'Распечатать письмо' : 'Начать стирание'"
      @click="emit('start')"
    />
  </div>
</template>

<style scoped>
.reveal {
  position: relative;
  container-type: inline-size;
  padding: 11% 3% 17%;
  user-select: none;
  -webkit-user-select: none;
}
.reveal[data-mechanic='scratch'] {
  padding: 10% 2% 11%;
}
.open-paper {
  position: absolute;
  inset: 13% 3% 15%;
  border-radius: 1rem;
}
[data-mechanic='scratch'] .open-paper {
  inset: 8% 2% 18%;
}
.open-paper:focus-visible {
  outline-color: var(--cmp-ink);
}
.amount {
  font-size: 9cqw;
  line-height: 1.05;
  font-weight: 400;
  letter-spacing: -0.035em;
  max-width: 95%;
  text-align: center;
  overflow-wrap: anywhere;
}
.amount.long {
  font-size: 5.2cqw;
}
canvas,
.hint {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
canvas {
  opacity: 0;
  pointer-events: none;
}
.armed canvas {
  opacity: 1;
  pointer-events: auto;
  cursor: crosshair;
  touch-action: none;
}
.hint {
  pointer-events: none;
  font-size: 5.8cqw;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 500;
}
.armed .hint {
  background: radial-gradient(ellipse closest-side, #f7d998 15%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .opened canvas {
    transition: opacity 0.36s ease-out;
  }
  .open-paper:active {
    box-shadow: inset 0 0 0 100vmax #00000006;
  }
}
</style>

<script setup lang="ts">
/**
 * A single, quiet burst of paper confetti in the wheel's own colours, played once when the
 * certificate arrives. Canvas only, no dependency; decorative (aria-hidden, no pointer events)
 * and skipped entirely under prefers-reduced-motion.
 */
const props = withDefaults(defineProps<{ colors: string[]; pieces?: number }>(), { pieces: 70 })

const canvas = ref<HTMLCanvasElement | null>(null)
const done = ref(false)
let frame = 0

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  angle: number
  spin: number
  flip: number
  flipSpeed: number
  color: string
}

const DURATION_MS = 2400
const GRAVITY = 0.00055
const DRAG = 0.985

onMounted(() => {
  const el = canvas.value
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    done.value = true
    return
  }
  const ctx = el.getContext('2d')
  if (!ctx) {
    done.value = true
    return
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = el.clientWidth
  const height = el.clientHeight
  el.width = Math.round(width * dpr)
  el.height = Math.round(height * dpr)
  ctx.scale(dpr, dpr)

  const palette = props.colors.length ? props.colors : ['#b59d65']
  // Two bursts from the upper corners, angled inward, so the paper falls around the card.
  const pieces: Piece[] = Array.from({ length: props.pieces }, (_, i) => {
    const fromLeft = i % 2 === 0
    const angle = (fromLeft ? -55 : -125) + (Math.random() - 0.5) * 50
    const speed = 0.55 + Math.random() * 0.55
    const rad = (angle * Math.PI) / 180
    return {
      x: fromLeft ? width * 0.08 : width * 0.92,
      y: height * 0.32,
      vx: Math.cos(rad) * speed,
      vy: Math.sin(rad) * speed,
      w: 5 + Math.random() * 5,
      h: 8 + Math.random() * 6,
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.012,
      flip: Math.random() * Math.PI,
      flipSpeed: 0.006 + Math.random() * 0.01,
      color: palette[i % palette.length]!,
    }
  })

  const start = performance.now()
  let last = start
  const tick = (now: number) => {
    const dt = Math.min(now - last, 32)
    last = now
    const elapsed = now - start
    ctx.clearRect(0, 0, width, height)
    // Fade the whole burst out over its last third.
    ctx.globalAlpha = Math.max(0, Math.min(1, (DURATION_MS - elapsed) / (DURATION_MS / 3)))
    for (const p of pieces) {
      p.vy += GRAVITY * dt
      p.vx *= DRAG ** (dt / 16)
      p.vy *= DRAG ** (dt / 16)
      p.x += p.vx * dt + Math.sin(p.flip) * 0.15
      p.y += p.vy * dt
      p.angle += p.spin * dt
      p.flip += p.flipSpeed * dt
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.scale(1, Math.cos(p.flip))
      ctx.fillStyle = p.color
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
      ctx.restore()
    }
    if (elapsed < DURATION_MS) frame = requestAnimationFrame(tick)
    else done.value = true
  }
  frame = requestAnimationFrame(tick)
})

onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <canvas
    v-if="!done"
    ref="canvas"
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 z-20 size-full"
  />
</template>

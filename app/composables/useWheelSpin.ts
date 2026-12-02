import type { MaybeRefOrGetter, Ref } from 'vue'
import { toValue } from 'vue'
import { computeTargetRotationDeg, cubicBezierY } from '~~/shared/domain/wheel'

export interface WheelSpinOptions {
  rotorRef: Ref<HTMLElement | null>
  pointerRef?: Ref<HTMLElement | null>
  durationMs?: number
  easing?: [number, number, number, number]
  pointerDeg?: MaybeRefOrGetter<number>
  initialDeg?: number
  fullTurns?: number
  enableHaptics?: boolean
}

export interface SpinRequest {
  winIndex: number
  sliceCount: number
  landingOffsetRatio?: number
  onFinish?: () => void
}

/**
 * WebKit-safe WAAPI wheel spin controller.
 * - Rotates an HTML <div> wrapper (never SVG <g> transform-origin).
 * - Syncs stationary pointer ticks in rAF via anim.currentTime + cubicBezierY (zero layout flush).
 * - Explicitly honors prefers-reduced-motion: reduce (WAAPI ignores CSS animation-duration rules).
 */
export function useWheelSpin(options: WheelSpinOptions) {
  const isSpinning = ref(false)
  const currentDeg = ref(options.initialDeg ?? 0)

  let activeAnim: Animation | null = null
  let alignmentAnim: Animation | null = null
  let pointerAnim: Animation | null = null
  let rafId: number | null = null
  let finishTimer: number | undefined

  function prefersReducedMotion() {
    return import.meta.client && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function cancelAlignment() {
    alignmentAnim?.cancel()
    alignmentAnim = null
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function cancelActive() {
    stopLoop()
    cancelAlignment()
    if (finishTimer !== undefined) {
      window.clearTimeout(finishTimer)
      finishTimer = undefined
    }
    if (activeAnim) {
      activeAnim.cancel()
      activeAnim = null
    }
    if (pointerAnim) {
      pointerAnim.cancel()
      pointerAnim = null
    }
    isSpinning.value = false
  }

  function applyStaticDeg(deg: number) {
    currentDeg.value = deg
    const el = options.rotorRef.value
    if (el) {
      el.style.transform = `rotate(${deg}deg)`
      el.style.willChange = 'auto'
    }
  }

  function triggerPointerTick(angularSpeedDegPerMs: number) {
    const pointerEl = options.pointerRef?.value
    if (!pointerEl || typeof pointerEl.animate !== 'function') return

    // Fast spin -> light quick flutter; slow final pegs -> deeper tactile deflection
    const isSlow = angularSpeedDegPerMs < 0.14
    const amp = isSlow ? 19 : 11
    const tickMs = isSlow ? 150 : 75

    pointerAnim?.cancel()
    pointerAnim = pointerEl.animate(
      [
        { transform: 'rotate(0deg)' },
        { transform: `rotate(-${amp}deg)`, offset: 0.25 },
        { transform: 'rotate(0deg)' },
      ],
      {
        duration: tickMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    )

    if (options.enableHaptics && isSlow && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(6)
      } catch {
        // Ignore restricted WebView vibration calls
      }
    }
  }

  function spinTo(req: SpinRequest) {
    if (isSpinning.value) return
    cancelAlignment()

    const durationMs = options.durationMs ?? 3900
    const easing = options.easing ?? [0.12, 0.85, 0.18, 1]
    const pointerDeg = toValue(options.pointerDeg) ?? 0
    const fullTurns = options.fullTurns ?? 5

    const targetDeg = computeTargetRotationDeg({
      currentDeg: currentDeg.value,
      winIndex: req.winIndex,
      sliceCount: req.sliceCount,
      landingOffsetRatio: req.landingOffsetRatio ?? 0.3 + Math.random() * 0.4,
      pointerDeg,
      fullTurns,
    })

    const el = options.rotorRef.value
    if (prefersReducedMotion() || !el || typeof el.animate !== 'function') {
      isSpinning.value = true
      applyStaticDeg(targetDeg)
      finishTimer = window.setTimeout(() => {
        finishTimer = undefined
        isSpinning.value = false
        req.onFinish?.()
      }, 240)
      return
    }

    const startDeg = currentDeg.value
    const sliceDeg = 360 / Math.max(1, req.sliceCount)
    isSpinning.value = true
    el.style.willChange = 'transform'

    const [x1, y1, x2, y2] = easing
    activeAnim = el.animate(
      [{ transform: `rotate(${startDeg}deg)` }, { transform: `rotate(${targetDeg}deg)` }],
      {
        duration: durationMs,
        easing: `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`,
        fill: 'forwards',
      }
    )

    let lastPeg = Math.floor((startDeg - pointerDeg) / sliceDeg)
    let prevDeg = startDeg
    let prevTimeMs = 0
    let lastTickTimestamp = 0

    const tick = (now: number) => {
      if (!activeAnim || !isSpinning.value) return
      const curTime = Number(activeAnim.currentTime ?? 0)
      const u = Math.min(1, Math.max(0, curTime / durationMs))
      const deg = startDeg + (targetDeg - startDeg) * cubicBezierY(u, x1, y1, x2, y2)
      const peg = Math.floor((deg - pointerDeg) / sliceDeg)
      const dt = Math.max(1, curTime - prevTimeMs)
      const speed = Math.abs(deg - prevDeg) / dt

      if (peg !== lastPeg && now - lastTickTimestamp >= 46) {
        lastPeg = peg
        lastTickTimestamp = now
        triggerPointerTick(speed)
      }

      prevDeg = deg
      prevTimeMs = curTime

      if (u < 1) {
        rafId = requestAnimationFrame(tick)
      }
    }

    rafId = requestAnimationFrame(tick)

    activeAnim.finished
      .then(() => {
        stopLoop()
        pointerAnim?.cancel()
        pointerAnim = null
        applyStaticDeg(targetDeg)
        activeAnim?.cancel()
        activeAnim = null
        isSpinning.value = false
        req.onFinish?.()
      })
      .catch(() => {
        // Cancelled cleanly via reset/unmount
      })
  }

  function focusSector(sectorIndex: number, sliceCount: number) {
    if (isSpinning.value) return
    cancelAlignment()
    const pointerDeg = toValue(options.pointerDeg) ?? 0
    const sliceDeg = 360 / Math.max(1, sliceCount)
    const midLocal = (sectorIndex + 0.5) * sliceDeg
    const targetMod = (((pointerDeg - midLocal) % 360) + 360) % 360
    const currentMod = ((currentDeg.value % 360) + 360) % 360
    const targetDeg = currentDeg.value + ((targetMod - currentMod + 540) % 360) - 180
    const el = options.rotorRef.value
    if (!prefersReducedMotion() && el && typeof el.animate === 'function') {
      const anim = el.animate(
        [{ transform: `rotate(${currentDeg.value}deg)` }, { transform: `rotate(${targetDeg}deg)` }],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      )
      alignmentAnim = anim
      anim.finished
        .then(() => {
          if (alignmentAnim !== anim) return
          applyStaticDeg(targetDeg)
          cancelAlignment()
        })
        .catch(() => {})
    } else {
      applyStaticDeg(targetDeg)
    }
  }

  onScopeDispose(() => {
    cancelActive()
  })

  return {
    isSpinning: readonly(isSpinning),
    currentDeg: readonly(currentDeg),
    spinTo,
    focusSector,
    applyStaticDeg,
    cancelActive,
  }
}

<script setup lang="ts">
import {
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Phone,
  Receipt,
  RotateCcw,
} from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely, downloadCertificatePng } from '~/utils/clipboard'
import {
  formatRuNumber,
  getPresetById,
  type CampaignSectorView,
  type CampaignViewModel,
  type EntitlementStatus,
} from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    sector?: CampaignSectorView
    code: string
    entitlement?: EntitlementViewDTO | null
    entitlementOpaqueId?: string
    entitlementStatus?: EntitlementStatus
    isTestMode?: boolean
    showCelebration?: boolean
    /** Arrived from a spin just now: the card rises in and its parts follow in turn. */
    arriving?: boolean
    showDemoReset?: boolean
    directSelect?: boolean
  }>(),
  {
    entitlement: null,
    sector: undefined,
    entitlementOpaqueId: 'test_preview',
    entitlementStatus: 'ISSUED',
    isTestMode: false,
    showCelebration: false,
    arriving: false,
    showDemoReset: false,
    directSelect: false,
  }
)

const emit = defineEmits<{
  resetDemo: []
  focusResult: []
  sqnsClick: []
}>()

const toast = useToast()
const copied = ref(false)
/** Bumped on every copy, so the code flashes again on a repeated press. */
const copyFlash = ref(0)
const qrExpanded = ref(false)
const qrId = useId()
let copyResetTimer: number | undefined
onBeforeUnmount(() => window.clearTimeout(copyResetTimer))

const preset = computed(() => getPresetById(props.campaign.presetId))
const isDarkPreset = computed(() => preset.value.tone === 'dark')

const effectiveStatus = computed<EntitlementStatus>(
  () => props.entitlement?.status ?? props.entitlementStatus
)
const isActiveVoucher = computed(() => effectiveStatus.value === 'ISSUED')
const effectiveCodeMode = computed(() => props.entitlement?.codeMode ?? props.sector?.codeMode)
const isStaticCode = computed(() => effectiveCodeMode.value === 'STATIC' && !props.isTestMode)

const effectiveCode = computed(() => {
  if (props.isTestMode) return 'TEST-0000'
  return props.entitlement?.code ?? props.code
})

const effectiveNominal = computed(
  () => props.entitlement?.shortLabel ?? props.sector?.shortLabel ?? ''
)

const serviceSubtitle = computed(() => {
  const prize = props.entitlement ?? props.sector
  return prize?.serviceLine?.trim() || prize?.fullTitle || ''
})

const effectiveHeadline = computed(
  () =>
    props.entitlement?.resultHeadline ||
    props.sector?.resultHeadlineOverride ||
    props.campaign.resultHeadline
)

const effectiveDescription = computed(
  () =>
    props.entitlement?.resultDescription ??
    (props.sector?.resultDescriptionOverride || props.campaign.resultDescription)
)
const effectiveResultImage = computed(() =>
  props.entitlement ? props.entitlement.resultImagePath : props.sector?.resultImagePath
)

const effectiveExpiresDisplay = computed(
  () => props.entitlement?.expiresAtMskLabel || props.campaign.expiresDisplay
)

const effectiveSqnsUrl = computed(
  () =>
    props.entitlement?.sqnsBookingUrl ||
    props.sector?.sqnsUrlOverride ||
    props.campaign.sqnsBookingUrl
)

const effectiveLookupToken = computed(
  () => props.entitlement?.opaqueLookupToken || props.entitlementOpaqueId
)

const effectiveRedeemedLabel = computed(() => props.entitlement?.redeemedAtMskLabel || 'ранее')

const effectiveTransferability = computed(
  () => props.entitlement?.transferability ?? props.campaign.transferability
)

const minimumCheckText = computed(() => {
  const amount = (props.entitlement ?? props.sector)?.minCheckRub
  return amount ? `При чеке от ${formatRuNumber(amount)} ₽` : ''
})

const conditionTerms = computed(() => {
  const parts: string[] = []
  const minAge = props.entitlement?.minAge ?? props.campaign.minAge
  const singleUse = props.entitlement?.singleUse ?? props.campaign.singleUse
  const nonStackable = props.entitlement?.nonStackable ?? props.campaign.nonStackable
  parts.push(`${minAge}+`)
  if (singleUse) parts.push('Однократно')
  if (nonStackable) parts.push('Не суммируется с акциями')
  parts.push(
    effectiveTransferability.value === 'TRANSFERABLE' ? 'Можно передать' : 'Привязан к телефону'
  )
  return parts
})

const statusBanner = computed(() => {
  if (effectiveStatus.value === 'REDEEMED') {
    return {
      icon: CheckCircle2,
      title: 'Сертификат уже использован',
      detail: `Погашен ${effectiveRedeemedLabel.value}. Вы можете записаться на новую процедуру в Re’Me Clinic.`,
      tone: 'bg-[var(--status-success-bg)] text-[var(--status-success-ink)] border-[var(--status-success-border)]',
    }
  }
  if (effectiveStatus.value === 'EXPIRED') {
    return {
      icon: CalendarClock,
      title: 'Срок действия сертификата истёк',
      detail: `Предложение действовало ${effectiveExpiresDisplay.value}.`,
      tone: 'bg-[var(--status-warning-bg)] text-[var(--status-warning-ink)] border-[var(--status-warning-border)]',
    }
  }
  if (effectiveStatus.value === 'VOIDED') {
    return {
      icon: Ban,
      title: 'Сертификат аннулирован',
      detail: 'Этот промокод больше не действует. По вопросам обратитесь к администратору клиники.',
      tone: 'bg-[var(--status-danger-bg)] text-[var(--status-danger-ink)] border-[var(--status-danger-border)]',
    }
  }
  return null
})

// Subtle matte paper confetti chips (disabled under prefers-reduced-motion via CSS)
const confettiChips = Array.from({ length: 12 }, (_, i) => ({
  left: `${9 + ((i * 7.4) % 82)}%`,
  delay: `${(i % 4) * 95}ms`,
  color: [
    'var(--reme-stone-300)',
    'var(--reme-olive-400)',
    'var(--reme-fig)',
    'var(--reme-champagne)',
  ][i % 4]!,
  w: i % 2 === 0 ? 7 : 5,
  h: i % 3 === 0 ? 10 : 7,
}))

async function handleCopy() {
  const ok = await copyTextSafely(effectiveCode.value)
  if (!ok) {
    toast.error('Не удалось скопировать промокод', 'Выделите код и скопируйте его вручную.')
    return
  }
  copied.value = true
  copyFlash.value += 1
  window.clearTimeout(copyResetTimer)
  copyResetTimer = window.setTimeout(() => {
    copied.value = false
  }, 2200)
}

function handleSaveCard() {
  const ok = downloadCertificatePng({
    nominal: effectiveNominal.value,
    serviceLine: serviceSubtitle.value,
    code: effectiveCode.value,
    expiresDisplay: effectiveExpiresDisplay.value,
    conditionsLine: [minimumCheckText.value, ...conditionTerms.value].filter(Boolean).join(' · '),
    dark: isDarkPreset.value,
  })
  if (ok) {
    toast.success('Сертификат сохранён', 'PNG-карточка загружена на устройство')
  }
}
</script>

<template>
  <div
    class="@container mx-auto flex w-full max-w-[var(--cmp-certificate-width)] flex-1 flex-col justify-center"
  >
    <div
      class="flex w-full flex-col px-[var(--cmp-gutter)] py-6 @3xl:py-12"
      :class="
        directSelect
          ? 'cursor-pointer [@media(hover:hover)]:hover:outline [@media(hover:hover)]:hover:outline-2 [@media(hover:hover)]:hover:outline-[var(--cmp-accent)]'
          : ''
      "
      @click="directSelect && emit('focusResult')"
    >
      <!-- Non-Active Entitlement Banner (REDEEMED / EXPIRED / VOIDED) -->
      <div
        v-if="statusBanner"
        role="status"
        class="mb-4 flex items-start gap-3 rounded-card border px-4 py-3 text-body"
        :class="statusBanner.tone"
      >
        <component :is="statusBanner.icon" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p class="font-semibold">{{ statusBanner.title }}</p>
          <p class="mt-0.5 opacity-90">{{ statusBanner.detail }}</p>
        </div>
      </div>

      <article
        class="relative overflow-hidden rounded-card border border-[var(--cmp-cert-face-border)] shadow-[var(--shadow-certificate)]"
        :class="{ 'certificate-arrive': arriving }"
      >
        <!-- Subtle Matte Celebration Drift on Win -->
        <div
          v-if="showCelebration && isActiveVoucher && !isDarkPreset"
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-0 top-0 z-20 h-28 overflow-hidden"
        >
          <span
            v-for="(chip, idx) in confettiChips"
            :key="idx"
            class="animate-reme-confetti absolute top-0 rounded-[2px]"
            :style="{
              left: chip.left,
              width: `${chip.w}px`,
              height: `${chip.h}px`,
              backgroundColor: chip.color,
              animationDelay: chip.delay,
            }"
          />
        </div>

        <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div
            class="relative isolate flex flex-col gap-4 overflow-hidden bg-[var(--cmp-cert-face-bg)] p-5 text-[var(--cmp-cert-face-ink)] @3xl:gap-6 @3xl:p-8"
          >
            <!-- Subtle Champagne Light-Sweep on Dark Preset -->
            <div
              v-if="showCelebration && isActiveVoucher && isDarkPreset"
              aria-hidden="true"
              class="animate-reme-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[color-mix(in_srgb,var(--cmp-cert-face-accent)_28%,transparent)] to-transparent"
            />

            <!-- The clinic monogram pressed into the paper. -->
            <RemeMark
              variant="monogram"
              crop="trimmed"
              aria-hidden="true"
              class="pointer-events-none absolute -right-[4%] -bottom-[6%] -z-10 hidden h-[44%] max-h-44 w-auto opacity-[0.045] @3xl:block"
            />

            <div class="flex items-center justify-between gap-4">
              <RemeMark variant="wordmark" crop="trimmed" class="h-5 w-auto" />
              <span
                class="text-right text-label font-medium wrap-anywhere text-[var(--cmp-cert-face-accent)]"
              >
                {{ effectiveHeadline }}
              </span>
            </div>

            <img
              v-if="effectiveResultImage"
              :src="effectiveResultImage"
              :alt="effectiveNominal"
              class="max-h-28 w-full rounded-control object-cover"
            />

            <div class="certificate-part" style="--part: 1">
              <h1
                tabindex="-1"
                class="reme-display text-[clamp(2rem,9cqw,3.5rem)] leading-[1.08] tracking-tight wrap-anywhere tabular-nums"
                :class="effectiveStatus === 'VOIDED' ? 'line-through' : ''"
              >
                {{ effectiveNominal }}
              </h1>
              <p
                v-if="serviceSubtitle && serviceSubtitle !== effectiveNominal"
                class="mt-2 text-body-lg font-medium wrap-anywhere @3xl:text-section"
              >
                {{ serviceSubtitle }}
              </p>

              <!-- The two conditions a patient plans around: until when, and from what bill. -->
              <ul class="mt-4 space-y-1 text-body font-medium tabular-nums">
                <li class="flex items-start gap-2">
                  <CalendarClock
                    class="mt-0.5 h-4 w-4 shrink-0"
                    :style="{ color: 'var(--cmp-cert-face-accent)' }"
                    aria-hidden="true"
                  />
                  <span>Действует {{ effectiveExpiresDisplay }}</span>
                </li>
                <li v-if="minimumCheckText" class="flex items-start gap-2">
                  <Receipt
                    class="mt-0.5 h-4 w-4 shrink-0"
                    :style="{ color: 'var(--cmp-cert-face-accent)' }"
                    aria-hidden="true"
                  />
                  <span>{{ minimumCheckText }}</span>
                </li>
              </ul>
            </div>

            <ul
              class="certificate-terms flex flex-wrap gap-x-3 gap-y-1 text-label text-[var(--cmp-cert-face-muted)]"
              aria-label="Условия сертификата"
            >
              <li v-for="term in conditionTerms" :key="term">{{ term }}</li>
            </ul>
          </div>

          <!-- The stub tears off along a perforation: the one divider on the card. -->
          <div
            class="flex flex-col gap-4 border-t border-dashed border-[var(--cmp-cert-stub-border)] bg-[var(--cmp-cert-stub-bg)] p-5 text-[var(--cmp-cert-stub-ink)] @3xl:border-t-0 @3xl:border-l @3xl:p-8"
          >
            <div
              v-if="effectiveStatus !== 'VOIDED'"
              class="certificate-part space-y-2"
              style="--part: 2"
            >
              <span class="block text-label font-medium text-[var(--cmp-cert-stub-muted)]">
                {{ isStaticCode ? 'Промокод акции (по номеру телефона)' : 'Персональный промокод' }}
              </span>
              <div
                class="relative isolate flex flex-wrap items-center justify-between gap-x-2 gap-y-1 overflow-hidden rounded-control bg-[var(--cmp-cert-code-bg)] py-1 pe-1 ps-3"
              >
                <!-- A brief light over the code confirms what was copied. -->
                <span
                  v-if="copyFlash"
                  :key="copyFlash"
                  aria-hidden="true"
                  class="certificate-code-flash pointer-events-none absolute inset-0 -z-10"
                />
                <span
                  class="font-mono max-w-full min-w-0 [overflow-wrap:anywhere] select-all text-body-lg font-semibold tracking-wide tabular-nums"
                  :class="!isActiveVoucher ? 'line-through' : ''"
                >
                  {{ effectiveCode }}
                </span>
                <button
                  v-if="isActiveVoucher"
                  type="button"
                  class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-1.5 text-body font-medium transition-colors duration-[var(--duration-fast)] [@media(hover:hover)]:hover:bg-[var(--reme-porcelain)]"
                  @click.stop="handleCopy"
                >
                  <Check v-if="copied" class="animate-reme-mark size-4" aria-hidden="true" />
                  <Copy v-else class="size-4" aria-hidden="true" />
                  <!-- Both words keep the button's width; only the current one is read out. -->
                  <span class="grid">
                    <span
                      class="certificate-copy-label col-start-1 row-start-1"
                      :class="{ 'opacity-0': copied }"
                      :aria-hidden="copied || undefined"
                      >Копировать</span
                    >
                    <span
                      class="certificate-copy-label col-start-1 row-start-1"
                      :class="{ 'opacity-0': !copied }"
                      :aria-hidden="!copied || undefined"
                      >Скопировано</span
                    >
                  </span>
                </button>
              </div>
              <p class="sr-only" aria-live="polite">{{ copied ? 'Промокод скопирован' : '' }}</p>
              <p
                v-if="isActiveVoucher && (isStaticCode || effectiveDescription)"
                class="text-body wrap-anywhere text-[var(--cmp-cert-stub-muted)]"
              >
                {{
                  isStaticCode
                    ? 'Назовите промокод и номер телефона администратору при визите.'
                    : effectiveDescription
                }}
              </p>
            </div>

            <div class="certificate-part no-print space-y-2" style="--part: 3">
              <a
                :href="effectiveSqnsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="flex min-h-12 w-full items-center justify-center gap-2 rounded-control bg-[var(--cmp-cert-cta-bg)] px-4 text-center text-body-lg font-semibold text-[var(--cmp-cert-cta-ink)] shadow-[inset_0_1px_0_rgb(255_255_255/0.14)] transition-[background-color,transform] duration-[var(--duration-instant)] active:scale-[0.98] [@media(hover:hover)]:hover:bg-[var(--cmp-cert-cta-bg-hover)]"
                @click.stop="emit('sqnsClick')"
              >
                <span>Записаться в Re’Me Clinic</span>
                <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
              </a>

              <button
                v-if="campaign.showSaveCertificate && isActiveVoucher"
                type="button"
                class="mx-auto flex min-h-11 items-center justify-center gap-1.5 rounded-control px-3 text-body font-medium [@media(hover:hover)]:hover:underline"
                @click.stop="handleSaveCard"
              >
                <Download class="h-4 w-4" aria-hidden="true" />
                <span>Сохранить сертификат</span>
              </button>

              <a
                v-if="!isActiveVoucher"
                href="tel:+74993722797"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] px-4 text-body font-medium"
                @click.stop
              >
                <Phone class="h-4 w-4" aria-hidden="true" />
                <span>Позвонить в клинику</span>
              </a>
            </div>

            <!-- Real Scannable Reception Verification QR (Opaque lookup token only) -->
            <div
              v-if="campaign.showResultQr && isActiveVoucher && !isStaticCode && !isTestMode"
              class="mt-auto"
            >
              <button
                type="button"
                class="flex min-h-11 w-full items-center justify-between gap-2 text-left text-body font-medium @3xl:hidden"
                :aria-expanded="qrExpanded"
                :aria-controls="qrId"
                @click.stop="qrExpanded = !qrExpanded"
              >
                <span>QR для проверки в клинике</span>
                <span class="text-label text-[var(--cmp-cert-stub-muted)]">
                  {{ qrExpanded ? 'Скрыть' : 'Показать' }}
                </span>
              </button>
              <div
                :id="qrId"
                class="items-center gap-3 pb-1 @3xl:flex @3xl:pb-0"
                :class="qrExpanded ? 'flex animate-reme-rise' : 'hidden'"
              >
                <div class="size-20 shrink-0 rounded-sm bg-[var(--reme-white)] p-1">
                  <QrCodeSvg :seed="`v1:ent_${effectiveLookupToken}`" label="QR-код сертификата" />
                </div>
                <p class="hidden text-caption text-[var(--cmp-cert-stub-muted)] @3xl:block">
                  QR для проверки в клинике
                </p>
              </div>
            </div>
          </div>
        </div>
      </article>

      <!-- Quiet Demo Reset Control (Preview / Test Mode Only) -->
      <div v-if="showDemoReset" class="no-print mt-4 text-center">
        <button
          type="button"
          class="inline-flex min-h-11 items-center gap-1.5 px-3 text-body"
          :style="{ color: 'var(--cmp-ink-muted)' }"
          @click.stop="emit('resetDemo')"
        >
          <RotateCcw class="h-3.5 w-3.5" />
          <span>Вернуться к колесу (тест)</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The won certificate takes the stage: it rises and settles, then its parts follow in reading
   order (prize, code, booking). The important result gets the longest entrance in the product. */
@keyframes certificate-arrive {
  from {
    opacity: 0;
    transform: translateY(24px) scale(0.97);
  }
}

.certificate-arrive {
  animation: certificate-arrive var(--duration-emphasis) var(--ease-out-standard) both;
}

.certificate-arrive .certificate-part {
  --reme-rise-distance: 10px;
  animation: reme-rise var(--duration-reveal) var(--ease-out-standard) both;
  animation-delay: calc(120ms + var(--part) * 80ms);
}

@keyframes certificate-code-flash {
  0% {
    opacity: 0;
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

.certificate-code-flash {
  background: color-mix(in srgb, var(--cmp-accent) 18%, transparent);
  animation: certificate-code-flash var(--duration-emphasis) var(--ease-out-standard) both;
}

.certificate-copy-label {
  transition: opacity var(--duration-fast) var(--ease-out-standard);
}

/* A dot before every term instead of separators between them. */
.certificate-terms li {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.certificate-terms li::before {
  width: 0.25rem;
  height: 0.25rem;
  border-radius: 9999px;
  background: currentColor;
  content: '';
  opacity: 0.6;
}
</style>

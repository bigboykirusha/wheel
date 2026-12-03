<script setup lang="ts">
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Phone,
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
    sector: CampaignSectorView
    code: string
    entitlement?: EntitlementViewDTO | null
    entitlementOpaqueId?: string
    entitlementStatus?: EntitlementStatus
    redeemedAtLabel?: string
    customerPhone?: string
    isTestMode?: boolean
    showCelebration?: boolean
    showDemoReset?: boolean
    directSelect?: boolean
  }>(),
  {
    entitlement: null,
    entitlementOpaqueId: 'test_preview',
    entitlementStatus: 'ISSUED',
    redeemedAtLabel: '',
    customerPhone: '',
    isTestMode: false,
    showCelebration: false,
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
const qrExpandedMobile = ref(false)

const preset = computed(() => getPresetById(props.campaign.presetId))
const isDarkPreset = computed(() => preset.value.tone === 'dark')
const isPillCta = computed(
  () =>
    props.campaign.presetId === 'warm-travertine' || props.campaign.presetId === 'warm-terracotta'
)

const effectiveStatus = computed<EntitlementStatus>(
  () => props.entitlement?.status ?? props.entitlementStatus
)
const isActiveVoucher = computed(() => effectiveStatus.value === 'ISSUED')
const effectiveCodeMode = computed(() => props.entitlement?.codeMode ?? props.sector.codeMode)
const isStaticCode = computed(() => effectiveCodeMode.value === 'STATIC' && !props.isTestMode)

const effectiveCode = computed(() => {
  if (props.isTestMode) return 'TEST-0000'
  return props.entitlement?.code ?? props.code
})

const effectiveNominal = computed(() => props.entitlement?.shortLabel || props.sector.shortLabel)

const serviceSubtitle = computed(() => {
  if (props.entitlement?.serviceLine?.trim()) return props.entitlement.serviceLine
  if (props.entitlement?.fullTitle?.trim()) return props.entitlement.fullTitle
  if (props.sector.serviceLine?.trim()) return props.sector.serviceLine
  return props.sector.fullTitle
})

const effectiveHeadline = computed(
  () =>
    props.entitlement?.resultHeadline ||
    props.sector.resultHeadlineOverride ||
    props.campaign.resultHeadline
)

const effectiveDescription = computed(
  () => props.entitlement?.resultDescription || props.campaign.resultDescription
)

const effectiveExpiresDisplay = computed(
  () => props.entitlement?.expiresAtMskLabel || props.campaign.expiresDisplay
)

const effectiveSqnsUrl = computed(
  () =>
    props.entitlement?.sqnsBookingUrl ||
    props.sector.sqnsUrlOverride ||
    props.campaign.sqnsBookingUrl
)

const effectiveLookupToken = computed(
  () => props.entitlement?.opaqueLookupToken || props.entitlementOpaqueId
)

const effectiveRedeemedLabel = computed(
  () => props.entitlement?.redeemedAtMskLabel || props.redeemedAtLabel || 'ранее'
)

const conditionsSummary = computed(() => {
  const parts: string[] = []
  const minCheck = props.entitlement ? props.entitlement.minCheckRub : props.sector.minCheckRub
  const minAge = props.entitlement?.minAge ?? props.campaign.minAge
  const singleUse = props.entitlement?.singleUse ?? props.campaign.singleUse
  const nonStackable = props.entitlement?.nonStackable ?? props.campaign.nonStackable
  const transferability = props.entitlement?.transferability ?? props.campaign.transferability

  if (minCheck) {
    parts.push(`от ${formatRuNumber(minCheck)} ₽`)
  }
  parts.push(`${minAge}+`)
  if (singleUse) parts.push('Однократно')
  if (nonStackable) parts.push('Не суммируется с акциями')
  parts.push(transferability === 'TRANSFERABLE' ? 'Можно передать' : 'Привязан к номеру телефона')
  return parts.join(' · ')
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
  if (ok) {
    copied.value = true
    toast.success('Промокод скопирован', effectiveCode.value)
    window.setTimeout(() => {
      copied.value = false
    }, 2200)
  }
}

function handleSaveCard() {
  const ok = downloadCertificatePng({
    nominal: effectiveNominal.value,
    serviceLine: serviceSubtitle.value,
    code: effectiveCode.value,
    expiresDisplay: effectiveExpiresDisplay.value,
    conditionsLine: conditionsSummary.value,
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
      class="flex w-full flex-col justify-center px-[var(--cmp-gutter)] py-5 @3xl:py-10"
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
        <component :is="statusBanner.icon" class="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p class="font-semibold">{{ statusBanner.title }}</p>
          <p class="mt-0.5 opacity-90">{{ statusBanner.detail }}</p>
        </div>
      </div>

      <!-- A warm line before the ticket on wide screens; on a phone it would push «Записаться» out of view. -->
      <p
        v-if="!statusBanner && isActiveVoucher"
        class="reme-display mb-6 hidden text-center text-title tracking-tight @3xl:block"
        :style="{ color: 'var(--cmp-ink)' }"
      >
        {{ showCelebration ? 'Поздравляем! Подарок ваш' : 'Ваш подарок' }}
      </p>

      <!-- UNIFIED 2-PANEL BOUTIQUE GIFT TICKET -->
      <article
        class="relative overflow-hidden rounded-card border"
        :class="{ 'certificate-reveal': showCelebration }"
        :style="{
          borderColor: isDarkPreset ? 'rgba(207, 184, 124, 0.24)' : 'var(--cmp-cert-face-border)',
          boxShadow: isDarkPreset
            ? '0 32px 72px -16px rgba(0, 0, 0, 0.55)'
            : 'var(--shadow-certificate)',
        }"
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

        <div class="grid grid-cols-1 @3xl:grid-cols-12">
          <!-- LEFT FACE: Sculpted Reward Value + Single-Source Validity & Conditions -->
          <div
            class="relative flex flex-col justify-between overflow-hidden p-5 @3xl:col-span-7 @3xl:p-9"
            :style="{
              background: 'var(--cmp-cert-face-bg)',
              color: 'var(--cmp-cert-face-ink)',
            }"
          >
            <!-- Subtle Champagne Light-Sweep on Dark Preset -->
            <div
              v-if="showCelebration && isActiveVoucher && isDarkPreset"
              aria-hidden="true"
              class="animate-reme-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[color-mix(in_srgb,var(--cmp-cert-face-accent)_28%,transparent)] to-transparent"
            />

            <div>
              <div
                class="flex items-center justify-between gap-3 border-b pb-4"
                :style="{ borderColor: 'var(--cmp-cert-face-rule)' }"
              >
                <RemeMark variant="wordmark" crop="trimmed" class="h-[18px] w-auto" />
                <span
                  class="text-label font-medium"
                  :style="{ color: 'var(--cmp-cert-face-accent)' }"
                >
                  {{ effectiveHeadline }}
                </span>
              </div>

              <!-- Optional Custom Per-Sector Result Image -->
              <img
                v-if="entitlement?.resultImagePath"
                :src="entitlement.resultImagePath"
                :alt="effectiveNominal"
                class="mt-4 max-h-28 w-full rounded-[12px] object-cover"
              />

              <!-- Hero Prize Nominal + Clean Non-Redundant Service Line -->
              <div class="mt-6 @3xl:mt-8">
                <h1
                  tabindex="-1"
                  class="reme-display text-[clamp(2rem,9cqw,3.625rem)] break-words leading-none tracking-[-0.03em] tabular-nums"
                  :class="effectiveStatus === 'VOIDED' ? 'line-through' : ''"
                >
                  {{ effectiveNominal }}
                </h1>
                <p class="mt-3 text-section font-medium">
                  {{ serviceSubtitle }}
                </p>

                <!-- Certificate validity -->
                <p
                  class="mt-4 inline-flex items-center gap-2 text-body font-medium tabular-nums"
                  :style="{
                    color: 'var(--cmp-cert-face-muted)',
                  }"
                >
                  <CalendarClock class="h-3.5 w-3.5 shrink-0" />
                  <span>Действует {{ effectiveExpiresDisplay }}</span>
                </p>
              </div>
            </div>

            <!-- Concise Frozen Terms Snapshot -->
            <div
              class="mt-6 border-t pt-4 text-legal"
              :style="{
                borderColor: 'var(--cmp-cert-face-rule)',
                color: 'var(--cmp-cert-face-muted)',
              }"
            >
              {{ conditionsSummary }}
            </div>
          </div>

          <!-- RIGHT PERFORATED REDEMPTION STUB -->
          <div
            class="relative flex flex-col gap-5 border-t border-dashed p-5 text-[var(--cmp-cert-stub-ink)] @3xl:col-span-5 @3xl:border-t-0 @3xl:border-l @3xl:p-7"
            :style="{
              backgroundColor: 'var(--cmp-cert-stub-bg)',
              borderColor: 'var(--cmp-cert-stub-border)',
            }"
          >
            <!-- Semicircular Perforation Notches on Desktop -->
            <span
              aria-hidden="true"
              class="hidden h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border @3xl:absolute @3xl:top-0 @3xl:left-0 @3xl:block"
              :style="{
                backgroundColor: 'var(--cmp-cert-notch-bg)',
                borderColor: 'var(--cmp-cert-face-border)',
              }"
            />
            <span
              aria-hidden="true"
              class="hidden h-5 w-5 -translate-x-1/2 translate-y-1/2 rounded-full border @3xl:absolute @3xl:bottom-0 @3xl:left-0 @3xl:block"
              :style="{
                backgroundColor: 'var(--cmp-cert-notch-bg)',
                borderColor: 'var(--cmp-cert-face-border)',
              }"
            />

            <!-- 1. Active promo code + one-tap copy (hidden when VOIDED) -->
            <div v-if="effectiveStatus !== 'VOIDED'" class="space-y-2">
              <span class="block text-label font-medium text-[var(--cmp-cert-stub-muted)]">
                {{ isStaticCode ? 'Промокод акции (по номеру телефона)' : 'Персональный промокод' }}
              </span>
              <div
                class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-control bg-[var(--reme-porcelain)] py-1 pr-1 pl-3"
              >
                <span
                  class="font-mono max-w-full min-w-0 [overflow-wrap:anywhere] select-all text-body-lg font-semibold tabular-nums"
                  :class="!isActiveVoucher ? 'line-through' : ''"
                >
                  {{ effectiveCode }}
                </span>
                <button
                  v-if="isActiveVoucher"
                  type="button"
                  class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border px-3 text-body font-medium transition-colors duration-[var(--duration-fast)]"
                  :class="
                    copied
                      ? 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-ink)]'
                      : 'border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] [@media(hover:hover)]:hover:bg-[var(--reme-porcelain)]'
                  "
                  @click.stop="handleCopy"
                >
                  <Check v-if="copied" class="h-4 w-4" />
                  <Copy v-else class="h-4 w-4" />
                  <span>{{ copied ? 'Скопировано' : 'Копировать' }}</span>
                </button>
              </div>
              <p
                v-if="customerPhone && isActiveVoucher"
                class="text-body text-[var(--cmp-cert-stub-muted)]"
              >
                Закреплён за номером
                <span class="whitespace-nowrap tabular-nums">{{ customerPhone }}</span>
              </p>
            </div>

            <!-- 2. Next step: booking (primary), then keeping a copy -->
            <div class="no-print space-y-2">
              <a
                :href="effectiveSqnsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="flex min-h-12 w-full items-center gap-2 text-body-lg font-medium text-[var(--cmp-accent-ink)] transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-92"
                :class="isPillCta ? 'justify-between py-1.5 pr-2 pl-5' : 'justify-center px-5'"
                :style="{
                  backgroundColor: 'var(--cmp-accent)',
                  borderRadius: 'var(--cmp-radius-cta)',
                }"
                @click.stop="emit('sqnsClick')"
              >
                <span>Записаться в Re’Me Clinic</span>
                <span
                  v-if="isPillCta"
                  class="flex h-9 w-9 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--cmp-accent-ink)_18%,transparent)]"
                >
                  <ArrowRight class="h-4 w-4" />
                </span>
                <ArrowUpRight v-else class="h-4 w-4" />
              </a>

              <button
                v-if="campaign.showSaveCertificate && isActiveVoucher"
                type="button"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] px-4 text-body font-medium transition-colors duration-[var(--duration-fast)] [@media(hover:hover)]:hover:bg-[var(--reme-porcelain)]"
                @click.stop="handleSaveCard"
              >
                <Download class="h-4 w-4" :style="{ color: 'var(--cmp-accent)' }" />
                <span>Сохранить сертификат (PNG)</span>
              </button>

              <a
                v-if="!isActiveVoucher"
                href="tel:+74993722797"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] px-4 text-body font-medium"
                @click.stop
              >
                <Phone class="h-4 w-4" :style="{ color: 'var(--cmp-accent)' }" />
                <span>Позвонить в клинику</span>
              </a>
            </div>

            <!-- 3. How to use it at the clinic -->
            <p class="text-body text-[var(--cmp-cert-stub-muted)]">
              <template v-if="isStaticCode">
                Назовите этот промокод и ваш номер телефона администратору при визите в клинику —
                предложение подтверждается по номеру.
              </template>
              <template v-else-if="isActiveVoucher">
                {{ effectiveDescription }}
              </template>
              <template v-else>
                Если у вас есть вопросы по сертификату, позвоните администратору Re’Me Clinic по
                номеру
                <strong class="font-medium text-[var(--cmp-cert-stub-ink)]">+7 499 372 27 97</strong
                >.
              </template>
            </p>

            <!-- Real Scannable Reception Verification QR (Opaque lookup token only) -->
            <div
              v-if="campaign.showResultQr && isActiveVoucher && !isStaticCode && !isTestMode"
              class="mt-auto border-t border-[var(--cmp-cert-face-border)] pt-2"
            >
              <div class="hidden items-center gap-3 @3xl:flex">
                <div
                  class="h-16 w-16 shrink-0 rounded-sm border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] p-1"
                >
                  <QrCodeSvg :seed="`v1:ent_${effectiveLookupToken}`" fg-color="#1F1D1A" />
                </div>
                <div class="text-caption text-[var(--cmp-cert-stub-muted)]">
                  <p class="font-medium text-[var(--cmp-cert-stub-ink)]">
                    QR для проверки в клинике
                  </p>
                  <p class="mt-0.5">Ускоряет проверку сертификата на ресепшн при оплате.</p>
                </div>
              </div>

              <div class="@3xl:hidden">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-between text-body font-medium"
                  :aria-expanded="qrExpandedMobile"
                  @click.stop="qrExpandedMobile = !qrExpandedMobile"
                >
                  <span>QR для проверки в клинике</span>
                  <span class="text-label font-medium" :style="{ color: 'var(--cmp-accent)' }">
                    {{ qrExpandedMobile ? 'Скрыть' : 'Показать' }}
                  </span>
                </button>
                <div v-if="qrExpandedMobile" class="mt-2 flex items-center gap-3 pb-1">
                  <div
                    class="h-20 w-20 shrink-0 rounded-sm border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] p-1"
                  >
                    <QrCodeSvg :seed="`v1:ent_${effectiveLookupToken}`" fg-color="#1F1D1A" />
                  </div>
                  <p class="text-caption text-[var(--cmp-cert-stub-muted)]">
                    Покажите экран администратору на ресепшн для быстрого сканирования.
                  </p>
                </div>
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
@keyframes certificate-arrive {
  from {
    transform: translateY(6px);
  }
  to {
    transform: translateY(0);
  }
}

.certificate-reveal {
  animation: certificate-arrive var(--duration-base) var(--ease-out-standard) both;
}
</style>

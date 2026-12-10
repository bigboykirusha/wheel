<script setup lang="ts">
import {
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Phone,
  ReceiptRussianRuble,
  RotateCcw,
} from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'
import { typo } from '~~/shared/domain/typography'
import {
  formatRuNumber,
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
    entitlementStatus?: EntitlementStatus
    isTestMode?: boolean
    /** Arrived from a spin just now: the card rises in and its parts follow in turn. */
    arriving?: boolean
    showDemoReset?: boolean
  }>(),
  {
    entitlement: null,
    sector: undefined,
    entitlementStatus: 'ISSUED',
    isTestMode: false,
    arriving: false,
    showDemoReset: false,
  }
)

const emit = defineEmits<{
  resetDemo: []
  sqnsClick: []
}>()

const toast = useToast()
const copied = ref(false)
/** Bumped on every copy, so the code flashes again on a repeated press. */
const copyFlash = ref(0)
let copyResetTimer: number | undefined
onBeforeUnmount(() => window.clearTimeout(copyResetTimer))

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

const effectiveRedeemedLabel = computed(() => props.entitlement?.redeemedAtMskLabel || 'ранее')

const minimumCheckText = computed(() => {
  const amount = (props.entitlement ?? props.sector)?.minCheckRub
  return amount ? `При чеке от ${formatRuNumber(amount)} ₽` : ''
})

/** Only a fresh live win gets the title; a status banner or the test stub speaks for itself. */
const hasResultTitle = computed(() => !statusBanner.value && !props.isTestMode)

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
      detail: `Этот сертификат больше нельзя использовать.`,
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
</script>

<template>
  <div
    class="@container mx-auto flex w-full max-w-[var(--cmp-certificate-width)] flex-1 flex-col justify-start @3xl:justify-center"
  >
    <div class="flex w-full flex-col px-[var(--cmp-gutter)] pt-5 pb-8 @3xl:pt-12 @3xl:pb-16">
      <!-- The peak of the page: a display title in the start screen's voice, then the ticket.
           It is the screen's one h1, where focus lands after the spin. -->
      <header v-if="hasResultTitle" class="mb-5 @3xl:mb-8">
        <h1
          tabindex="-1"
          class="reme-display text-title-lg tracking-[-0.025em] text-[var(--cmp-ink)] focus:outline-none @3xl:text-[2.75rem] @3xl:leading-[1.08]"
        >
          Подарок ваш
        </h1>
        <p
          class="mt-1.5 text-body text-pretty text-[var(--cmp-ink-secondary)] @3xl:mt-2 @3xl:text-body-lg"
        >
          {{ typo('Он закреплён за вашим номером телефона, промокод ниже.') }}
        </p>
      </header>

      <!-- Non-Active Entitlement Banner (REDEEMED / EXPIRED / VOIDED) -->
      <div
        v-if="statusBanner"
        role="status"
        class="mb-4 flex items-start gap-3 rounded-card border px-4 py-3 text-body"
        :class="statusBanner.tone"
      >
        <component :is="statusBanner.icon" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div>
          <p class="font-semibold">{{ typo(statusBanner.title) }}</p>
          <p class="mt-0.5">{{ typo(statusBanner.detail) }}</p>
        </div>
      </div>

      <article
        class="relative overflow-hidden rounded-card border border-[var(--cmp-cert-face-border)] shadow-[var(--shadow-certificate)]"
        :class="{ 'certificate-arrive': arriving }"
      >
        <div class="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div
            class="relative isolate flex flex-col gap-4 overflow-hidden bg-[var(--cmp-cert-face-bg)] p-5 text-[var(--cmp-cert-face-ink)] @3xl:gap-6 @3xl:p-8"
          >
            <div class="flex items-center justify-between gap-4">
              <RemeMark variant="wordmark" crop="trimmed" class="h-5 w-auto" />
              <span
                class="text-right text-label font-medium wrap-anywhere text-[var(--cmp-cert-face-accent)]"
              >
                {{ typo(effectiveHeadline) }}
              </span>
            </div>

            <img
              v-if="effectiveResultImage"
              :src="effectiveResultImage"
              alt=""
              class="max-h-28 w-full rounded-control object-cover"
            />

            <div>
              <component
                :is="hasResultTitle ? 'h2' : 'h1'"
                :tabindex="hasResultTitle ? undefined : -1"
                class="reme-display text-[clamp(2.25rem,10cqw,3.75rem)] leading-[1.02] tracking-[-0.035em] wrap-break-word tabular-nums"
                :class="effectiveStatus === 'VOIDED' ? 'line-through' : ''"
              >
                {{ typo(effectiveNominal) }}
              </component>
              <p
                v-if="serviceSubtitle && serviceSubtitle !== effectiveNominal"
                class="mt-2 max-w-[34ch] text-body-lg font-medium text-pretty wrap-break-word @3xl:text-section"
              >
                {{ typo(serviceSubtitle) }}
              </p>

              <!-- The two conditions a patient plans around: until when, and from what bill. -->
              <ul
                class="mt-5 space-y-1.5 border-t border-[var(--cmp-cert-face-border)] pt-4 text-body tabular-nums"
              >
                <li class="flex items-start gap-2">
                  <CalendarClock
                    class="mt-0.5 size-4 shrink-0"
                    :style="{ color: 'var(--cmp-cert-face-accent)' }"
                    aria-hidden="true"
                  />
                  <span>{{
                    typo(
                      `${isActiveVoucher ? 'Действует' : 'Срок действия'} ${effectiveExpiresDisplay}`
                    )
                  }}</span>
                </li>
                <li v-if="minimumCheckText" class="flex items-start gap-2">
                  <ReceiptRussianRuble
                    class="mt-0.5 size-4 shrink-0"
                    :style="{ color: 'var(--cmp-cert-face-accent)' }"
                    aria-hidden="true"
                  />
                  <span>{{ typo(minimumCheckText) }}</span>
                </li>
              </ul>
            </div>
          </div>

          <!-- The stub tears off along a perforation: the one divider on the card. -->
          <div
            class="flex flex-col gap-4 border-t border-dashed border-[var(--cmp-cert-stub-border)] bg-[var(--cmp-cert-stub-bg)] p-5 text-[var(--cmp-cert-stub-ink)] @3xl:border-t-0 @3xl:border-l @3xl:p-8"
          >
            <div v-if="effectiveStatus !== 'VOIDED'" class="space-y-2">
              <span class="block text-label font-medium text-[var(--cmp-cert-stub-muted)]">
                {{ isStaticCode ? 'Промокод акции (по номеру телефона)' : 'Персональный промокод' }}
              </span>
              <div
                class="@container/code relative isolate flex items-center justify-between gap-2 overflow-hidden rounded-control bg-[var(--cmp-cert-code-bg)] py-1 pe-1 ps-3.5"
              >
                <!-- A brief light over the code confirms what was copied. -->
                <span
                  v-if="copyFlash"
                  :key="copyFlash"
                  aria-hidden="true"
                  class="certificate-code-flash pointer-events-none absolute inset-0 -z-10"
                />
                <span
                  class="font-mono min-w-0 whitespace-nowrap select-all text-body-lg font-semibold tracking-[0.02em] tabular-nums @max-[17.5rem]/code:text-body @max-[17.5rem]/code:tracking-normal"
                  :class="!isActiveVoucher ? 'line-through' : ''"
                >
                  {{ effectiveCode }}
                </span>
                <button
                  v-if="isActiveVoucher"
                  type="button"
                  class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-body font-medium transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--cmp-cert-stub-ink)_7%,transparent)]"
                  @click.stop="handleCopy"
                >
                  <Check v-if="copied" class="animate-reme-mark size-4" aria-hidden="true" />
                  <Copy v-else class="size-4" aria-hidden="true" />
                  <!-- Both words keep the button's width; only the current one is read out. In a
                       narrow stub both step down a size, so the code keeps one line and the button its name. -->
                  <span class="grid @max-[17.5rem]/code:text-label">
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
                      >Готово</span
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
                    ? typo('Назовите промокод и номер телефона администратору при визите.')
                    : typo(effectiveDescription)
                }}
              </p>
            </div>

            <div class="no-print space-y-2">
              <a
                :href="effectiveSqnsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-control bg-[var(--cmp-cert-cta-bg)] px-5 text-center text-body-lg font-medium text-[var(--cmp-cert-cta-ink)] transition-[background-color,transform] duration-[var(--duration-instant)] active:scale-[0.98] hover:bg-[var(--cmp-cert-cta-bg-hover)]"
                @click.stop="emit('sqnsClick')"
              >
                <span>Записаться в Re’Me Clinic</span>
                <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
              </a>

              <a
                v-if="!isActiveVoucher"
                href="tel:+74993722797"
                class="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-[var(--cmp-cert-stub-control-border)] bg-[var(--reme-white)] px-4 text-body font-medium"
                @click.stop
              >
                <Phone class="size-4" aria-hidden="true" />
                <span>Позвонить в клинику</span>
              </a>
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
          <RotateCcw class="size-3.5" aria-hidden="true" />
          <span>Вернуться к колесу (тест)</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Calm fade-in without bounce or staggered cascade. */
.certificate-arrive {
  animation: reme-fade-in var(--duration-base) var(--ease-out-standard) both;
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
</style>

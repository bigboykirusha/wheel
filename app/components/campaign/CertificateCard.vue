<script setup lang="ts">
import {
  ArrowUpRight,
  Ban,
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Phone,
  ReceiptRussianRuble,
} from '@lucide/vue'
import CampaignBrand from './CampaignBrand.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'
import { CLINIC_PHONE } from '~~/shared/constants/clinic'
import { MARKETING_CONSENT } from '~~/shared/constants/domain'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'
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

    /** Arrived from a spin just now: the card rises in and its parts follow in turn. */
    arriving?: boolean
  }>(),
  {
    entitlement: null,
    sector: undefined,
    entitlementStatus: 'ISSUED',
    arriving: false,
  }
)

const emit = defineEmits<{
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
const isStaticCode = computed(() => effectiveCodeMode.value === 'STATIC')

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

// Reminders are the separate advertising consent (38-FZ Art. 18), asked here after the win rather
// than on the form. In the admin preview there is no entitlement, so the switch only flips locally.
const remindersOn = ref(props.entitlement?.remindersEnabled ?? false)
const remindersBusy = ref(false)
watch(
  () => props.entitlement?.remindersEnabled,
  (value) => {
    remindersOn.value = value ?? false
  }
)
const advertisingUrl = computed(() =>
  isSafeHttpUrl(props.campaign.advertisingConsentUrl)
    ? props.campaign.advertisingConsentUrl
    : 'https://reme-clinic.ru/advertising-consent'
)
async function setReminders(enabled: boolean) {
  if (remindersBusy.value) return
  if (!props.entitlement) {
    remindersOn.value = enabled
    return
  }
  remindersBusy.value = true
  try {
    const res = await $fetch<{ remindersEnabled: boolean }>(
      `/api/public/campaigns/${encodeURIComponent(props.campaign.slug)}/reminders`,
      { method: 'POST', body: { enabled } }
    )
    remindersOn.value = res.remindersEnabled
  } catch {
    toast.error(
      enabled ? 'Не получилось включить напоминания' : 'Не получилось отключить напоминания',
      'Попробуйте ещё раз или позвоните в клинику.'
    )
  } finally {
    remindersBusy.value = false
  }
}

const effectiveRedeemedLabel = computed(() => props.entitlement?.redeemedAtMskLabel || 'ранее')

const minimumCheckText = computed(() => {
  const amount = (props.entitlement ?? props.sector)?.minCheckRub
  return amount ? `При чеке от ${formatRuNumber(amount)} ₽` : ''
})

const statusBanner = computed(() => {
  if (effectiveStatus.value === 'REDEEMED') {
    return {
      icon: CheckCircle2,
      title: 'Сертификат уже использован',
      detail: `Погашен ${effectiveRedeemedLabel.value}. Вы можете записаться на новую процедуру в Re’Me Clinic.`,
      tone: 'bg-[var(--cmp-status-success-bg)] text-[var(--cmp-status-success-ink)] border-[var(--cmp-status-success-border)]',
    }
  }
  if (effectiveStatus.value === 'EXPIRED') {
    return {
      icon: CalendarClock,
      title: 'Срок действия сертификата истёк',
      detail: `Этот сертификат больше нельзя использовать.`,
      tone: 'bg-[var(--cmp-status-warning-bg)] text-[var(--cmp-status-warning-ink)] border-[var(--cmp-status-warning-border)]',
    }
  }
  if (effectiveStatus.value === 'VOIDED') {
    return {
      icon: Ban,
      title: 'Сертификат аннулирован',
      detail: 'Этот промокод больше не действует. По вопросам обратитесь к администратору клиники.',
      tone: 'bg-[var(--cmp-status-danger-bg)] text-[var(--cmp-status-danger-ink)] border-[var(--cmp-status-danger-border)]',
    }
  }
  return null
})

async function handleCopy() {
  const ok = await copyTextSafely(props.code)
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
      <header v-if="!statusBanner" class="mb-5 @3xl:mb-8">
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
              <CampaignBrand
                :campaign="campaign"
                class="h-5 w-auto max-w-[45%] [&.holiday-wordmark]:brightness-0 [&.holiday-wordmark]:invert"
              />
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
              class="certificate-image max-h-28 w-full rounded-control object-cover"
            />

            <div>
              <component
                :is="statusBanner ? 'h1' : 'h2'"
                :tabindex="statusBanner ? -1 : undefined"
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
                  <!-- A box one line tall centres the icon on the first line of text. -->
                  <span class="flex h-lh shrink-0 items-center">
                    <CalendarClock
                      class="size-4"
                      :style="{ color: 'var(--cmp-cert-face-accent)' }"
                      aria-hidden="true"
                    />
                  </span>
                  <span>{{
                    typo(
                      `${isActiveVoucher ? 'Действует' : 'Срок действия'} ${effectiveExpiresDisplay}`
                    )
                  }}</span>
                </li>
                <li v-if="minimumCheckText" class="flex items-start gap-2">
                  <span class="flex h-lh shrink-0 items-center">
                    <ReceiptRussianRuble
                      class="size-4"
                      :style="{ color: 'var(--cmp-cert-face-accent)' }"
                      aria-hidden="true"
                    />
                  </span>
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
                class="@container/code relative isolate flex min-h-[3.25rem] items-center justify-between gap-2 overflow-hidden rounded-control border border-[var(--cmp-cert-code-plate-border)] bg-[var(--cmp-cert-code-plate-bg)] p-[3px] ps-3.5"
              >
                <!-- 3px padding + 1px border = 4px inset, so «Копировать» keeps a concentric
                     radius: calc(var(--radius-control-token) - 4px), 44px tall inside 52px. -->
                <!-- A brief light over the code confirms what was copied. -->
                <span
                  v-if="copyFlash"
                  :key="copyFlash"
                  aria-hidden="true"
                  class="certificate-code-flash pointer-events-none absolute inset-0 -z-10"
                />
                <span
                  class="font-mono min-w-0 wrap-anywhere select-all text-body-lg font-semibold tracking-[0.02em] tabular-nums @max-[17.5rem]/code:text-body @max-[17.5rem]/code:tracking-normal"
                  :class="!isActiveVoucher ? 'line-through' : ''"
                >
                  {{ code }}
                </span>
                <button
                  v-if="isActiveVoucher"
                  type="button"
                  class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[calc(var(--radius-control-token)-4px)] px-2.5 text-body font-medium transition-colors duration-[var(--duration-fast)] hover:bg-[color-mix(in_srgb,var(--cmp-cert-stub-ink)_7%,transparent)] focus-visible:-outline-offset-2"
                  @click.stop="handleCopy"
                >
                  <Check v-if="copied" class="animate-reme-mark size-4" aria-hidden="true" />
                  <Copy v-else class="size-4" aria-hidden="true" />
                  <!-- Both words keep the button's width; only the current one is read out. In a
                       narrow stub (320px phones, the two-column ticket on tablets) the code steps down
                       a size and the button keeps only its icon, so a generated code stays on one line (a long
                       static code may still wrap rather than overflow);
                       the word remains the button's accessible name. -->
                  <span class="grid @max-[17.5rem]/code:sr-only">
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
                class="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-control bg-[var(--cmp-cert-cta-bg)] px-5 text-center text-body-lg font-medium text-[var(--cmp-cert-cta-ink)] transition-[background-color,transform] duration-[var(--duration-instant)] motion-safe:active:scale-[0.98] hover:bg-[var(--cmp-cert-cta-bg-hover)]"
                @click.stop="emit('sqnsClick')"
              >
                <span class="min-w-0 text-center text-balance wrap-break-word">{{
                  typo(
                    (entitlement ? entitlement.bookingLabel : sector?.bookingLabel) ||
                      'Записаться в Re’Me Clinic'
                  )
                }}</span>
                <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
              </a>

              <div v-if="isActiveVoucher || remindersOn">
                <button
                  type="button"
                  class="flex min-h-11 w-full items-center justify-center gap-2 rounded-control border border-[var(--cmp-cert-stub-control-border)] px-4 text-body font-medium text-[var(--cmp-cert-stub-ink)] transition-colors hover:bg-[var(--cmp-cert-code-bg)] aria-disabled:opacity-60"
                  :aria-disabled="remindersBusy || undefined"
                  :aria-busy="remindersBusy || undefined"
                  :aria-describedby="remindersOn ? undefined : 'certificate-reminder-consent'"
                  @click.stop="setReminders(!remindersOn)"
                >
                  <component
                    :is="remindersOn ? BellOff : BellRing"
                    class="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{{ remindersOn ? 'Не напоминать' : 'Напомнить о подарке' }}</span>
                </button>
                <p
                  v-if="!remindersOn"
                  id="certificate-reminder-consent"
                  class="mt-2 text-label text-[var(--cmp-cert-stub-muted)]"
                >
                  {{ MARKETING_CONSENT.beforeLink
                  }}<a
                    :href="advertisingUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="underline underline-offset-2"
                    @click.stop
                    >{{ MARKETING_CONSENT.consentLink }}</a
                  >{{ MARKETING_CONSENT.afterLink }}
                </p>
              </div>

              <!-- A secondary action is a link: the stub keeps one filled button. -->
              <div v-if="!isActiveVoucher" class="flex justify-center">
                <a
                  :href="CLINIC_PHONE.href"
                  class="campaign-text-link whitespace-nowrap tabular-nums text-[var(--cmp-cert-stub-ink)]"
                  @click.stop
                >
                  <Phone class="-ms-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>Позвонить: {{ CLINIC_PHONE.display }}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
/* Calm fade-in without bounce or staggered cascade. */
/* The ticket is drawn up out of the wheel: it rises, settles to full size and unmasks from the
   bottom edge, like a slip pulled from an envelope. */
@keyframes certificate-draw {
  from {
    opacity: 0;
    transform: translateY(1.5rem) scale(0.96);
    clip-path: inset(35% 0 0 0 round var(--radius-card-token));
  }
  60% {
    opacity: 1;
  }
  to {
    transform: none;
    clip-path: inset(0 0 0 0 round var(--radius-card-token));
  }
}

.certificate-arrive {
  animation: certificate-draw var(--duration-emphasis) var(--ease-out-standard) both;
}

@media (prefers-reduced-motion: reduce) {
  .certificate-arrive {
    animation: reme-fade-in var(--duration-base) linear both;
  }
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

/* A photo keeps its edge on any stub: 10% ink on light paper, 10% white on the dark presets. */
.certificate-image {
  outline: 1px solid color-mix(in srgb, var(--cmp-cert-face-ink) 10%, transparent);
  outline-offset: -1px;
}

.certificate-copy-label {
  transition: opacity var(--duration-fast) var(--ease-out-standard);
}
</style>

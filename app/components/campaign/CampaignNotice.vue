<script setup lang="ts">
import { ArrowUpRight, Phone } from '@lucide/vue'
import CampaignBrand from './CampaignBrand.vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import { CLINIC_PHONE } from '~~/shared/constants/clinic'
import { DEFAULT_SQNS_BOOKING_URL } from '~~/shared/domain/sqns'
import type { CampaignViewModel } from '~~/shared/constants/presets'
import { typo } from '~~/shared/domain/typography'

/**
 * A full-page message in the campaign's own preset and frame: a 404, a failed load or a
 * certificate that can no longer be shown. One main action (the slot, or booking by default),
 * then the clinic phone as a text link.
 */
const props = withDefaults(
  defineProps<{
    title: string
    description: string
    presetId?: string
    campaign?: CampaignViewModel | null
    /** Hide the Tilda page's own chrome duplicate: an embed has no header. */
    embedded?: boolean
    bookingUrl?: string
  }>(),
  {
    presetId: 'brandbook-olive',
    campaign: null,
    embedded: false,
    bookingUrl: DEFAULT_SQNS_BOOKING_URL,
  }
)

defineSlots<{ action?: () => unknown }>()
const preset = computed(() => props.campaign?.presetId ?? props.presetId)
</script>

<template>
  <div
    data-surface="campaign"
    :data-preset="preset"
    class="campaign-notice flex flex-col bg-[var(--cmp-canvas)] text-[var(--cmp-ink)] antialiased"
    :class="embedded ? 'min-h-full' : 'min-h-dvh'"
  >
    <header v-if="!embedded" class="bg-[var(--cmp-header-bg)]">
      <div class="campaign-notice-header">
        <template v-if="campaign">
          <CampaignBrand v-if="campaign.showLogo" :campaign="campaign" class="h-6 w-auto md:h-7" />
        </template>
        <RemeMark v-else variant="wordmark" crop="trimmed" class="h-6 w-auto md:h-7" />
      </div>
    </header>
    <main class="flex flex-1 flex-col justify-center px-[var(--cmp-gutter)] py-10 text-center">
      <div class="mx-auto w-full max-w-[var(--cmp-message-width)]">
        <h1
          tabindex="-1"
          class="reme-display mx-auto max-w-[22ch] text-title-lg text-balance tracking-[-0.025em] focus:outline-none md:text-[2.75rem] md:leading-[1.08]"
        >
          {{ typo(title) }}
        </h1>
        <p
          class="mx-auto mt-3 max-w-[40ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]"
        >
          {{ typo(description) }}
        </p>
        <div class="mx-auto mt-7 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
          <slot name="action">
            <a
              :href="bookingUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="campaign-cta w-full sm:w-auto"
            >
              <span>Записаться в Re’Me Clinic</span>
              <ArrowUpRight class="-me-0.5 size-4 shrink-0" aria-hidden="true" />
            </a>
          </slot>
          <a
            :href="CLINIC_PHONE.href"
            class="campaign-text-link px-4 whitespace-nowrap tabular-nums"
          >
            <Phone class="-ms-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{{ CLINIC_PHONE.display }}</span>
          </a>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.campaign-notice-header {
  display: flex;
  align-items: center;
  max-inline-size: var(--cmp-content-width);
  min-block-size: 3.5rem;
  margin-inline: auto;
  padding-inline: var(--cmp-gutter);
  background: linear-gradient(var(--cmp-hairline), var(--cmp-hairline)) bottom center /
    calc(100% - 2 * var(--cmp-gutter)) 1px no-repeat;
}

/* Same header height as the campaign page from 768px, so the brand does not jump. */
@media (min-width: 48rem) {
  .campaign-notice-header {
    min-block-size: 4.5rem;
  }
}
</style>

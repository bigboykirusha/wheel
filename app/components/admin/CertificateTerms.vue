<script setup lang="ts">
import { CalendarClock, Receipt } from '@lucide/vue'
import type { CertificateConditions, LeadDetailDTO } from '~~/shared/domain/lead-detail'
import { certificateRestrictions, prizeLimits } from '~~/shared/domain/public-terms'

const props = defineProps<{
  item: CertificateConditions & Pick<LeadDetailDTO, 'expiresAtMsk' | 'originalExpiresAtMsk'>
}>()
const limits = computed(() => prizeLimits(props.item))
</script>

<template>
  <div class="space-y-1.5 wrap-anywhere text-pretty text-ink-secondary">
    <p class="flex items-start gap-2 tabular-nums">
      <CalendarClock aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-ink-muted" />
      <span>
        До {{ item.expiresAtMsk }}
        <span v-if="item.expiresAtMsk !== item.originalExpiresAtMsk" class="block text-label">
          Изначально до {{ item.originalExpiresAtMsk }}
        </span>
      </span>
    </p>
    <div v-if="limits.length" class="flex items-start gap-2 font-medium text-ink tabular-nums">
      <Receipt aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-ink-muted" />
      <div>
        <p v-for="limit in limits" :key="limit">{{ limit }}</p>
      </div>
    </div>
    <p>Услуги: {{ item.eligibleServices }}</p>
    <p class="text-label text-pretty">
      {{ certificateRestrictions(item).replaceAll(' · ', '\u00a0· ') }}
    </p>
  </div>
</template>

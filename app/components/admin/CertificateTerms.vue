<script setup lang="ts">
import { CalendarClock, Receipt } from '@lucide/vue'
import type { LeadDetailDTO } from '~~/shared/domain/lead-detail'
import { formatRuNumber } from '~~/shared/constants/presets'

defineProps<{
  item: Pick<
    LeadDetailDTO,
    | 'expiresAtMsk'
    | 'originalExpiresAtMsk'
    | 'eligibleServices'
    | 'minCheckRub'
    | 'maxDiscountRub'
    | 'minAge'
    | 'singleUse'
    | 'nonStackable'
  >
}>()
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
    <div
      v-if="item.minCheckRub || item.maxDiscountRub"
      class="flex items-start gap-2 font-medium text-ink tabular-nums"
    >
      <Receipt aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-ink-muted" />
      <div>
        <p v-if="item.minCheckRub">Чек от {{ formatRuNumber(item.minCheckRub) }} ₽</p>
        <p v-if="item.maxDiscountRub">Скидка до {{ formatRuNumber(item.maxDiscountRub) }} ₽</p>
      </div>
    </div>
    <p>Услуги: {{ item.eligibleServices }}</p>
    <p>
      {{ item.minAge }}+ · {{ item.singleUse ? 'однократно' : 'многократно' }} ·
      {{ item.nonStackable ? 'не суммируется с акциями' : 'суммируется с акциями' }}
    </p>
  </div>
</template>

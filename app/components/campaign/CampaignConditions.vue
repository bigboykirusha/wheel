<script setup lang="ts">
import type { CampaignViewModel } from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

const props = defineProps<{ terms: CampaignViewModel | EntitlementViewDTO; expires?: string }>()
const restrictions = computed(() => {
  const t = props.terms
  return [
    String(t.minAge ?? 18) + '+',
    t.singleUse && 'Однократно',
    t.transferability === 'PHONE_BOUND' && 'По номеру телефона',
    props.expires,
    t.nonStackable && 'Не суммируется с акциями',
    t.patientEligibility === 'NEW_ONLY' && 'Только для первого визита',
    t.patientEligibility === 'EXISTING_ONLY' && 'Только для повторного визита',
    t.stackableWithLoyalty !== undefined &&
      (t.stackableWithLoyalty ? 'Можно использовать бонусы' : 'Бонусы не применяются'),
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>
<template>
  <p>{{ restrictions }}</p>
  <p v-if="terms.rulesSummaryText">{{ terms.rulesSummaryText }}</p>
  <p>{{ terms.organizerLegalLine }}</p>
  <a
    v-if="terms.rulesUrl"
    :href="terms.rulesUrl"
    target="_blank"
    rel="noopener noreferrer"
    class="inline-flex min-h-11 items-center underline underline-offset-4"
    >Правила акции</a
  >
</template>

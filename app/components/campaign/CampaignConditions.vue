<script setup lang="ts">
import { certificateRestrictions } from '~~/shared/domain/public-terms'
import type { CampaignViewModel } from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

defineProps<{ terms: CampaignViewModel | EntitlementViewDTO; expires?: string }>()
</script>
<template>
  <p>{{ certificateRestrictions(terms, expires) }}</p>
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

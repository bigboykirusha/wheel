<script setup lang="ts">
import { certificateRestrictions } from '~~/shared/domain/public-terms'
import type { CampaignViewModel } from '~~/shared/constants/presets'
import CampaignDocumentLink from './CampaignDocumentLink.vue'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'

defineProps<{ terms: CampaignViewModel; expires?: string }>()
</script>
<template>
  <p>{{ certificateRestrictions(terms, expires) }}</p>
  <p v-if="terms.rulesSummaryText">{{ terms.rulesSummaryText }}</p>
  <p>{{ terms.organizerLegalLine }}</p>
  <CampaignDocumentLink
    v-if="terms.rulesUrl && isSafeHttpUrl(terms.rulesUrl)"
    kind="rules"
    :campaign="terms"
    :href="terms.rulesUrl"
    class="inline-flex min-h-11 items-center underline underline-offset-4"
    >Правила акции</CampaignDocumentLink
  >
</template>

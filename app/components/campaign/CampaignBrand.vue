<script setup lang="ts">
import RemeMark from '~/components/brand/RemeMark.vue'
import { HOLIDAY_LOGO, MANAGED_UPLOAD_PATH } from '~~/shared/constants/campaign-art'
import type { CampaignViewModel } from '~~/shared/constants/presets'

const props = defineProps<{ campaign: CampaignViewModel }>()
const uploaded = computed(() => {
  const path = props.campaign.logoImagePath
  return path && MANAGED_UPLOAD_PATH.test(path) ? path : undefined
})
</script>

<template>
  <img
    v-if="uploaded"
    :src="uploaded"
    alt="Re’Me Clinic"
    class="max-w-full object-contain object-left"
  />
  <img
    v-else-if="campaign.presetId === 'new-year-fir'"
    :src="HOLIDAY_LOGO"
    alt="Re’Me Clinic"
    class="holiday-wordmark"
  />
  <RemeMark v-else variant="wordmark" crop="trimmed" />
</template>

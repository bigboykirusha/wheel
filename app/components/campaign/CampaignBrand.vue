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
  <!-- The artwork is 660 × 257. Its letterforms occupy the middle 168 px.
       Reserve the full width while aligning the text with the regular vector wordmark. -->
  <span
    v-else-if="campaign.presetId === 'new-year-fir'"
    class="holiday-wordmark relative inline-block shrink-0"
  >
    <img
      :src="HOLIDAY_LOGO"
      alt="Re’Me Clinic"
      width="660"
      height="257"
      class="absolute top-1/2 left-0 w-full -translate-y-1/2"
    />
  </span>
  <RemeMark v-else variant="wordmark" crop="trimmed" />
</template>
<style scoped>
.holiday-wordmark {
  aspect-ratio: 660 / 168;
  margin-inline-start: -0.375em;
}
</style>

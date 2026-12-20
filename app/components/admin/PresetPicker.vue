<script setup lang="ts">
import { CURATED_PRESETS, type PresetId } from '~~/shared/constants/presets'
import CampaignCover from './CampaignCover.vue'
defineProps<{ mechanic?: import('~~/shared/domain/mechanic').Mechanic }>()
const value = defineModel<PresetId>({ required: true })
</script>
<template>
  <div class="@container">
    <div
      class="grid grid-cols-2 gap-2.5 @min-[30rem]:grid-cols-3"
      role="group"
      aria-label="Оформление акции"
    >
      <button
        v-for="preset in CURATED_PRESETS"
        :key="preset.id"
        type="button"
        :aria-pressed="value === preset.id"
        :title="preset.subtitle"
        class="ui-thumbnail"
        @click="value = preset.id"
      >
        <CampaignCover
          :mechanic="mechanic"
          :preset-id="preset.id"
          class="h-18 w-full @min-[30rem]:h-22"
        />
        <span
          class="flex flex-1 items-center px-2.5 py-2 text-label font-medium text-balance text-ink"
          >{{ preset.name }}</span
        >
      </button>
    </div>
  </div>
</template>

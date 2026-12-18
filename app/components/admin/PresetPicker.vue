<script setup lang="ts">
import { Check } from '@lucide/vue'
import { CURATED_PRESETS, STANDARD_PRESETS, type PresetId } from '~~/shared/constants/presets'
import CampaignCover from './CampaignCover.vue'
const value = defineModel<PresetId>({ required: true })
const props = defineProps<{ showHidden?: boolean }>()
const presets = computed(() =>
  props.showHidden || value.value === 'anime-sakura' ? CURATED_PRESETS : STANDARD_PRESETS
)
</script>
<template>
  <div class="@container">
    <div
      class="grid grid-cols-2 gap-2.5 @min-[30rem]:grid-cols-3"
      role="group"
      aria-label="Оформление акции"
    >
      <button
        v-for="preset in presets"
        :key="preset.id"
        type="button"
        :aria-pressed="value === preset.id"
        :title="preset.subtitle"
        class="relative flex min-w-0 flex-col overflow-hidden rounded-control border border-border bg-surface text-left hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:ring-1 aria-pressed:ring-accent"
        @click="value = preset.id"
      >
        <CampaignCover :preset-id="preset.id" class="h-18 w-full @min-[30rem]:h-22" />
        <span
          v-if="value === preset.id"
          aria-hidden="true"
          class="absolute top-2 left-2 grid size-6 place-items-center rounded-full bg-ink text-surface shadow-sm"
          ><Check class="size-4"
        /></span>
        <span
          class="flex flex-1 items-center px-2.5 py-2 text-label font-medium text-balance text-ink"
          >{{ preset.name }}</span
        >
      </button>
    </div>
  </div>
</template>

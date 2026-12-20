<script setup lang="ts">
import { Mail, Disc3, Ticket } from '@lucide/vue'
import { mechanics, mechanicLabels, type Mechanic } from '~~/shared/domain/mechanic'

const value = defineModel<Mechanic>({ required: true })
const icons = { wheel: Disc3, envelope: Mail, scratch: Ticket }
</script>
<template>
  <fieldset class="min-w-0">
    <legend class="mb-1.5 text-label font-medium text-ink-secondary">Механика</legend>
    <div class="ui-segmented @container grid grid-cols-3">
      <button
        v-for="item in mechanics"
        :key="item"
        type="button"
        :aria-pressed="value === item"
        class="px-1"
        @click="value = item"
      >
        <component
          :is="icons[item]"
          aria-hidden="true"
          class="size-4 shrink-0 @max-[21rem]:hidden"
        />
        {{ mechanicLabels[item] }}
      </button>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { ArrowRight, Check, Code2, Copy, Download, ExternalLink, QrCode } from '@lucide/vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import { CAMPAIGN_PLACEMENTS } from '~~/shared/constants/placements'
import UiTabs from '~/components/ui/UiTabs.vue'
import { useToast } from '~/composables/useToast'
import { copyTextSafely } from '~/utils/clipboard'
import {
  buildCampaignPublicUrl,
  buildTildaInlineSnippet,
  buildTildaPopupSnippet,
  buildTildaUtmPassthroughSnippet,
} from '~~/shared/domain/tilda'

const props = defineProps<{
  open: boolean
  campaignId: string
  campaignName: string
  slug: string
  publicOrigin: string
  isPublished: boolean
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const toast = useToast()
const tab = ref<'link' | 'qr' | 'tilda'>('link')
const placement = ref('tilda_banner')
const placements = [
  { value: 'tilda_banner', label: CAMPAIGN_PLACEMENTS.tilda_banner },
  { value: 'telegram', label: CAMPAIGN_PLACEMENTS.telegram },
  { value: 'custom', label: 'Своя ссылка' },
]
const linkUtmSource = ref('')
const qrUtmSource = ref('')
const tildaMode = ref<'popup' | 'inline' | 'utm'>('popup')
const copiedKey = ref<string | null>(null)
const qrSource = computed(() => qrUtmSource.value.trim() || 'qr_clinic')

let copyResetTimer: number | undefined
onBeforeUnmount(() => window.clearTimeout(copyResetTimer))

watch(
  () => props.campaignId,
  () => {
    tab.value = 'link'
    placement.value = 'tilda_banner'
    linkUtmSource.value = ''
    qrUtmSource.value = ''
    tildaMode.value = 'popup'
    copiedKey.value = null
  }
)

const shareTabs = [
  { id: 'link', label: 'Ссылка' },
  { id: 'qr', label: CAMPAIGN_PLACEMENTS.qr_clinic },
  { id: 'tilda', label: 'Код для Tilda' },
]

const tildaModeTabs = [
  { id: 'popup', label: 'Попап' },
  { id: 'inline', label: 'На странице' },
  { id: 'utm', label: 'UTM-метки' },
]

const directUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: props.publicOrigin,
    slug: props.slug,
    utmSource: placement.value === 'custom' ? linkUtmSource.value : placement.value,
  })
)

const qrUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: props.publicOrigin,
    slug: props.slug,
    utmSource: qrSource.value,
  })
)

const activeSnippet = computed(() => {
  if (tildaMode.value === 'popup') {
    return buildTildaPopupSnippet({ publicOrigin: props.publicOrigin, slug: props.slug })
  }
  if (tildaMode.value === 'inline') {
    return buildTildaInlineSnippet({ publicOrigin: props.publicOrigin, slug: props.slug })
  }
  return buildTildaUtmPassthroughSnippet(props.publicOrigin)
})

function qrDownloadHref(format: 'svg' | 'png') {
  return `/api/admin/campaigns/${props.campaignId}/qr.${format}?utm_source=${encodeURIComponent(qrSource.value)}`
}

watch([tab, directUrl, qrUrl, activeSnippet], () => {
  copiedKey.value = null
})

async function copyValue(key: string, text: string, label: string) {
  const ok = await copyTextSafely(text)
  if (ok) {
    copiedKey.value = key
    toast.success(label)
    window.clearTimeout(copyResetTimer)
    copyResetTimer = window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null
    }, 2000)
  }
}

// The Tilda mock-up page exists only in development builds (see nuxt.config.ts).
const showTildaMockup = import.meta.dev
</script>

<template>
  <UiDialog
    :open="open"
    title="Размещение акции"
    :description="campaignName"
    size="lg"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4">
      <div
        v-if="!isPublished"
        class="rounded-control border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-label text-status-warning"
      >
        Акция пока в черновике. Опубликуйте её, чтобы ссылка и QR-код открывались у пациентов.
      </div>

      <UiTabs
        v-model="tab"
        :items="shareTabs"
        variant="segmented"
        size="sm"
        stretch
        aria-label="Способ размещения акции"
      />

      <!-- TAB 1: DIRECT LINK & TILDA BUTTON (RECOMMENDED) -->
      <div v-if="tab === 'link'" class="space-y-4">
        <UiSelect v-model="placement" :options="placements" label="Где разместить ссылку" />
        <UiInput
          v-if="placement === 'custom'"
          v-model="linkUtmSource"
          :maxlength="120"
          label="Метка канала"
          optional-label="необязательно"
          placeholder="Например: tilda_banner"
          hint="Позволяет видеть в разделе «Аналитика», откуда пришли участники."
          autocomplete="off"
          :spellcheck="false"
        />
        <div>
          <p class="text-label font-medium text-ink-secondary">Ссылка на акцию</p>
          <p
            class="mt-1.5 rounded-control border border-border bg-canvas px-3 py-2.5 font-mono text-label break-all text-ink"
          >
            {{ directUrl }}
          </p>

          <!-- Phones: two full-width rows; from 640px side by side at their own width. -->
          <div class="mt-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <UiButton
              variant="primary"
              size="sm"
              @click="copyValue('direct', directUrl, 'Ссылка скопирована')"
            >
              <Check v-if="copiedKey === 'direct'" aria-hidden="true" class="size-4" />
              <Copy v-else aria-hidden="true" class="size-4" />
              <span>{{ copiedKey === 'direct' ? 'Скопировано' : 'Копировать ссылку' }}</span>
            </UiButton>

            <UiButton
              v-if="isPublished"
              variant="secondary"
              size="sm"
              :href="directUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink aria-hidden="true" class="size-4" />
              <span>Открыть</span>
            </UiButton>
          </div>
        </div>

        <div
          v-if="placement === 'tilda_banner'"
          class="border-t border-border pt-4 text-label leading-relaxed"
        >
          <p class="font-semibold text-ink">Как поставить ссылку на кнопку или баннер в Tilda</p>
          <ol class="mt-2 list-decimal space-y-1 pl-4 text-ink-secondary">
            <li>Откройте нужную страницу сайта в Tilda (например, «Специальные предложения»).</li>
            <li>
              В настройках кнопки вставьте скопированную ссылку вместо старой ссылки GameLead.
            </li>
            <li>Опубликуйте страницу. Дальше призы меняются здесь, без правок сайта.</li>
          </ol>
        </div>
      </div>

      <!-- TAB 2: PRINTABLE QR CODE -->
      <div v-else-if="tab === 'qr'" class="space-y-4">
        <UiInput
          v-model="qrUtmSource"
          :maxlength="64"
          label="Метка канала"
          optional-label="по умолчанию qr_clinic"
          placeholder="qr_clinic"
          hint="Так в «Аналитике» будут видны пациенты, отсканировавшие код."
          autocomplete="off"
          :spellcheck="false"
        />

        <div class="flex flex-col items-center">
          <div class="size-44 rounded-control border border-border bg-surface p-2">
            <QrCodeSvg :seed="qrUrl" fg-color="#1F1D1A" />
          </div>
          <p class="mt-3 break-all text-center font-mono text-caption text-ink-secondary">
            {{ qrUrl }}
          </p>
        </div>

        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <UiButton
            variant="primary"
            size="sm"
            @click="copyValue('qr-link', qrUrl, 'Ссылка для QR скопирована')"
          >
            <QrCode aria-hidden="true" class="size-4" />
            <span>Копировать ссылку</span>
          </UiButton>
          <UiButton variant="secondary" size="sm" :href="qrDownloadHref('png')" external>
            <Download aria-hidden="true" class="size-4" />
            <span>Скачать PNG</span>
          </UiButton>
          <UiButton variant="secondary" size="sm" :href="qrDownloadHref('svg')" external>
            <Download aria-hidden="true" class="size-4" />
            <span>Скачать SVG</span>
          </UiButton>
        </div>
      </div>

      <!-- TAB 3: OPTIONAL TILDA T123 EMBED / POPUP SNIPPETS -->
      <div v-else class="space-y-3.5">
        <UiTabs
          v-model="tildaMode"
          :items="tildaModeTabs"
          variant="segmented"
          size="sm"
          stretch
          aria-label="Режим кода для Tilda"
        />

        <p class="text-caption leading-relaxed text-ink-secondary">
          <template v-if="tildaMode === 'popup'">
            Добавьте блок <strong>«Другое → T123 HTML-код»</strong> в конец страницы Tilda, вставьте
            код ниже, а в ссылке любой кнопки укажите
            <code class="font-mono text-ink">#reme-wheel</code>. Колесо загружается по клику.
          </template>
          <template v-else-if="tildaMode === 'inline'">
            Добавьте блок <strong>«T123 HTML-код»</strong> в том месте страницы Tilda, где должно
            отображаться колесо. Высота подстраивается автоматически.
          </template>
          <template v-else>
            Необязательный скрипт для подвала Tilda: автоматически переносит рекламные метки (<code
              class="font-mono text-ink"
              >utm_*</code
            >, <code class="font-mono text-ink">yclid</code>) со страницы клиники на прямые кнопки
            колеса.
          </template>
        </p>

        <pre
          tabindex="0"
          aria-label="Код для вставки на сайт"
          class="max-h-48 overflow-auto focus-visible:outline-2 focus-visible:outline-focus rounded-control border border-border bg-canvas p-3 font-mono text-caption text-ink"
          >{{ activeSnippet }}</pre>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <UiButton
            variant="primary"
            size="sm"
            @click="copyValue('snippet', activeSnippet, 'HTML-код для Tilda скопирован')"
          >
            <Check v-if="copiedKey === 'snippet'" aria-hidden="true" class="size-4" />
            <Code2 v-else aria-hidden="true" class="size-4" />
            <span>{{
              copiedKey === 'snippet' ? 'Код скопирован' : 'Копировать код для T123'
            }}</span>
          </UiButton>

          <NuxtLink
            v-if="showTildaMockup"
            :to="`/admin/tilda-playground?slug=${encodeURIComponent(slug)}`"
            external
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control text-label font-medium text-accent dense:min-h-9 hover:underline"
            @click="emit('update:open', false)"
          >
            <span>Проверить на макете страницы Tilda</span>
            <ArrowRight aria-hidden="true" class="size-4" />
          </NuxtLink>
        </div>
      </div>
    </div>
  </UiDialog>
</template>

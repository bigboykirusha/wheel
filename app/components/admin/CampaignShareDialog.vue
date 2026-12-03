<script setup lang="ts">
import { ArrowRight, Check, Code2, Copy, Download, ExternalLink, QrCode } from '@lucide/vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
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
const utmSource = ref('')
const tildaMode = ref<'popup' | 'inline' | 'utm'>('popup')
const copiedKey = ref<string | null>(null)
const qrSource = computed(() => utmSource.value.trim() || 'qr_clinic')

const shareTabs = [
  { id: 'link', label: 'Ссылка и кнопка Tilda' },
  { id: 'qr', label: 'QR-код для клиники' },
  { id: 'tilda', label: 'Код для блока T123' },
]

const directUrl = computed(() =>
  buildCampaignPublicUrl({
    publicOrigin: props.publicOrigin,
    slug: props.slug,
    utmSource: utmSource.value,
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

async function copyValue(key: string, text: string, label: string) {
  const ok = await copyTextSafely(text)
  if (ok) {
    copiedKey.value = key
    toast.success(label)
    window.setTimeout(() => {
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
    title="Размещение на сайте Tilda и QR-код"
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
        aria-label="Способ размещения акции"
      />

      <!-- TAB 1: DIRECT LINK & TILDA BUTTON (RECOMMENDED) -->
      <div v-if="tab === 'link'" class="space-y-4">
        <div class="rounded-card border border-border bg-canvas p-4">
          <p class="text-label font-semibold text-ink">Прямая ссылка на акцию (рекомендуется)</p>
          <p
            class="font-mono mt-1.5 break-all rounded-control border border-border bg-surface px-3 py-2 text-caption text-ink"
          >
            {{ directUrl }}
          </p>

          <div class="mt-3 flex flex-wrap items-center gap-2">
            <UiButton
              variant="primary"
              size="sm"
              @click="copyValue('direct', directUrl, 'Ссылка скопирована')"
            >
              <Check v-if="copiedKey === 'direct'" class="size-4" />
              <Copy v-else class="size-4" />
              <span>{{ copiedKey === 'direct' ? 'Скопировано' : 'Копировать ссылку' }}</span>
            </UiButton>

            <a
              v-if="isPublished"
              :href="directUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-label font-medium text-ink dense:min-h-9 [@media(hover:hover)]:hover:bg-surface-elevated"
            >
              <ExternalLink class="size-4" />
              <span>Открыть</span>
            </a>
          </div>
        </div>

        <UiInput
          v-model="utmSource"
          label="Метка канала (необязательно)"
          placeholder="Например: tilda_banner, telegram, vk_post"
          hint="Позволяет видеть в разделе «Аналитика», откуда пришли участники."
        />

        <div class="rounded-card border border-border bg-surface p-4 text-label leading-relaxed">
          <p class="font-semibold text-ink">
            Как подключить к кнопке или баннеру на reme-clinic.ru:
          </p>
          <ol class="mt-2 list-decimal space-y-1 pl-4 text-ink-secondary">
            <li>
              Откройте нужную страницу в Tilda (например, карточку «Специальные предложения»).
            </li>
            <li>
              В настройках кнопки укажите скопированную ссылку выше вместо старой ссылки GameLead.
            </li>
            <li>
              Нажмите «Опубликовать» в Tilda — в дальнейшем менять призы можно прямо здесь без
              правок сайта.
            </li>
          </ol>
        </div>
      </div>

      <!-- TAB 2: PRINTABLE QR CODE -->
      <div v-else-if="tab === 'qr'" class="space-y-4">
        <UiInput
          v-model="utmSource"
          label="Метка для статистики (по умолчанию qr_clinic)"
          placeholder="qr_clinic"
        />

        <div class="flex flex-col items-center rounded-card border border-border bg-canvas p-5">
          <div class="h-44 w-44 rounded-control border border-border bg-surface p-2">
            <QrCodeSvg :seed="qrUrl" fg-color="#18181B" />
          </div>
          <p class="font-mono mt-3 break-all text-center text-caption text-ink-secondary">
            {{ qrUrl }}
          </p>
        </div>

        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <UiButton
            variant="primary"
            size="sm"
            @click="copyValue('qr-link', qrUrl, 'Ссылка для QR скопирована')"
          >
            <QrCode class="size-4" />
            <span>Копировать ссылку</span>
          </UiButton>
          <a
            :href="qrDownloadHref('png')"
            class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-label font-medium text-ink dense:min-h-9 [@media(hover:hover)]:hover:bg-surface-elevated"
          >
            <Download class="size-4" />
            <span>Скачать PNG (печать)</span>
          </a>
          <a
            :href="qrDownloadHref('svg')"
            class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-border-strong bg-surface px-3 text-label font-medium text-ink dense:min-h-9 [@media(hover:hover)]:hover:bg-surface-elevated"
          >
            <Download class="size-4" />
            <span>Скачать SVG (макет)</span>
          </a>
        </div>
      </div>

      <!-- TAB 3: OPTIONAL TILDA T123 EMBED / POPUP SNIPPETS -->
      <div v-else class="space-y-3.5">
        <div class="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <button
            type="button"
            :aria-pressed="tildaMode === 'popup'"
            class="min-h-11 rounded-control border px-3 py-2 text-left text-label transition-colors dense:min-h-9"
            :class="
              tildaMode === 'popup'
                ? 'border-accent bg-accent/8 font-semibold text-ink'
                : 'border-border bg-surface text-ink-secondary [@media(hover:hover)]:hover:text-ink'
            "
            @click="tildaMode = 'popup'"
          >
            Всплывающее окно (#reme-wheel)
          </button>
          <button
            type="button"
            :aria-pressed="tildaMode === 'inline'"
            class="min-h-11 rounded-control border px-3 py-2 text-left text-label transition-colors dense:min-h-9"
            :class="
              tildaMode === 'inline'
                ? 'border-accent bg-accent/8 font-semibold text-ink'
                : 'border-border bg-surface text-ink-secondary [@media(hover:hover)]:hover:text-ink'
            "
            @click="tildaMode = 'inline'"
          >
            Встроенный блок на странице
          </button>
          <button
            type="button"
            :aria-pressed="tildaMode === 'utm'"
            class="min-h-11 rounded-control border px-3 py-2 text-left text-label transition-colors dense:min-h-9"
            :class="
              tildaMode === 'utm'
                ? 'border-accent bg-accent/8 font-semibold text-ink'
                : 'border-border bg-surface text-ink-secondary [@media(hover:hover)]:hover:text-ink'
            "
            @click="tildaMode = 'utm'"
          >
            Автопередача UTM на кнопки
          </button>
        </div>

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
          class="font-mono max-h-48 overflow-auto rounded-control border border-border bg-canvas p-3 text-caption text-ink"
          >{{ activeSnippet }}</pre>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <UiButton
            variant="primary"
            size="sm"
            @click="copyValue('snippet', activeSnippet, 'HTML-код для Tilda скопирован')"
          >
            <Check v-if="copiedKey === 'snippet'" class="size-4" />
            <Code2 v-else class="size-4" />
            <span>{{
              copiedKey === 'snippet' ? 'Код скопирован' : 'Копировать код для T123'
            }}</span>
          </UiButton>

          <NuxtLink
            v-if="showTildaMockup"
            :to="`/admin/tilda-playground?slug=${encodeURIComponent(slug)}`"
            class="inline-flex min-h-11 items-center gap-1.5 rounded-control text-label font-medium text-accent dense:min-h-9 [@media(hover:hover)]:hover:underline"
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

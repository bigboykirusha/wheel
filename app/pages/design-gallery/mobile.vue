<script setup lang="ts">
import { RotateCcw } from '@lucide/vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import type { KeyboardLab } from '~/composables/useKeyboardInset'

definePageMeta({ layout: false })
useSeoMeta({ title: 'Телефоны и клавиатура — Re’Me Clinic' })

interface Device {
  id: string
  label: string
  width: number
  height: number
  /** Status bar or Dynamic Island: the top safe area. */
  status: number
  /** Home indicator or gesture bar: the bottom safe area. */
  home: number
  /** The keyboard with its suggestion strip, measured from the bottom edge of the screen. */
  keyboard: number
  notch: 'island' | 'none' | 'camera'
}

// Approximate CSS sizes of common phones, enough to see where the claim ends up.
const IPHONES: Device[] = [
  {
    id: 'se',
    label: 'iPhone SE',
    width: 375,
    height: 667,
    status: 20,
    home: 0,
    keyboard: 304,
    notch: 'none',
  },
  {
    id: '15',
    label: 'iPhone 15',
    width: 393,
    height: 852,
    status: 59,
    home: 34,
    keyboard: 380,
    notch: 'island',
  },
  {
    id: 'max',
    label: 'iPhone 15 Pro Max',
    width: 430,
    height: 932,
    status: 59,
    home: 34,
    keyboard: 392,
    notch: 'island',
  },
]
const ANDROIDS: Device[] = [
  {
    id: 'compact',
    label: 'Android 360 × 800',
    width: 360,
    height: 800,
    status: 28,
    home: 24,
    keyboard: 316,
    notch: 'camera',
  },
  {
    id: 'pixel',
    label: 'Pixel 7',
    width: 412,
    height: 915,
    status: 32,
    home: 24,
    keyboard: 344,
    notch: 'camera',
  },
]

interface Browser {
  id: string
  name: string
  platform: 'ios' | 'android'
  /** cover: the keyboard lies over the page; shrink: the browser makes the page shorter. */
  keyboard: 'cover' | 'shrink'
  /** Browser bars under the status bar and above the home bar. */
  top: number
  bottom: number
}

const BROWSERS: Browser[] = [
  { id: 'safari', name: 'Safari', platform: 'ios', keyboard: 'cover', top: 0, bottom: 99 },
  {
    id: 'telegram-ios',
    name: 'Telegram на iPhone',
    platform: 'ios',
    keyboard: 'cover',
    top: 56,
    bottom: 0,
  },
  {
    id: 'chrome',
    name: 'Chrome на Android',
    platform: 'android',
    keyboard: 'cover',
    top: 56,
    bottom: 0,
  },
  {
    id: 'telegram-android',
    name: 'Telegram на Android',
    platform: 'android',
    keyboard: 'shrink',
    top: 56,
    bottom: 0,
  },
]

const KEY_ROWS = [
  [...'йцукенгшщзх'],
  [...'фывапролджэ'],
  ['⇧', ...'ячсмитьбю', '⌫'],
  ['123', 'пробел', 'ввод'],
]

const { data: active } = await useFetch<{ activeCampaign: { slug: string } | null }>(
  '/api/public/active-slug'
)
const slugInput = ref(active.value?.activeCampaign?.slug ?? '')
const slug = ref(slugInput.value)
let typingTimer: ReturnType<typeof setTimeout> | undefined
watch(slugInput, (value) => {
  clearTimeout(typingTimer)
  typingTimer = setTimeout(() => (slug.value = value.trim()), 600)
})
const iphoneId = ref('15')
const androidId = ref('compact')
const keyboardOpen = ref(false)
const zones = ref(true)
const adapt = ref(true)

const iphone = computed(() => IPHONES.find((d) => d.id === iphoneId.value) ?? IPHONES[1]!)
const android = computed(() => ANDROIDS.find((d) => d.id === androidId.value) ?? ANDROIDS[0]!)
const src = computed(() => (slug.value ? `/c/${encodeURIComponent(slug.value)}` : ''))

const phones = computed(() =>
  BROWSERS.map((browser) => {
    const device = browser.platform === 'ios' ? iphone.value : android.value
    const page = device.height - device.status - browser.top - browser.bottom - device.home
    // The keyboard rises from the bottom edge over the home bar and the bottom browser bar first.
    const covered = keyboardOpen.value
      ? Math.max(0, device.keyboard - device.home - browser.bottom)
      : 0
    const frame = browser.keyboard === 'shrink' ? page - covered : page
    return { browser, device, page, covered, frame, visible: page - covered }
  })
)

interface Reading {
  claim: { top: number; bottom: number } | null
  button: { top: number; bottom: number } | null
  field: boolean
}
const readings = reactive<Record<string, Reading | null>>({})
const stage = ref<HTMLElement | null>(null)
const frameOf = (id: string) =>
  stage.value?.querySelector<HTMLIFrameElement>(`iframe[data-browser="${id}"]`) ?? null

// Elements of a frame belong to its own window: `instanceof HTMLElement` is false for them.
function box(el: Element | null | undefined) {
  if (!el || !(el as HTMLElement).offsetParent) return null
  const rect = el.getBoundingClientRect()
  return { top: Math.round(rect.top), bottom: Math.round(rect.bottom) }
}

function fieldOf(doc: Document) {
  return doc.querySelector<HTMLElement>(
    '.campaign-actions input:not([type=checkbox]):not([tabindex="-1"]), .campaign-actions select'
  )
}

function measure() {
  for (const { browser } of phones.value) {
    const doc = frameOf(browser.id)?.contentDocument
    if (!doc) {
      readings[browser.id] = null
      continue
    }
    const button = [...doc.querySelectorAll('.campaign-actions .campaign-cta')].find(box)
    readings[browser.id] = {
      claim: box(doc.querySelector('.campaign-actions')),
      button: box(button),
      field: !!box(fieldOf(doc)),
    }
  }
}

type Phone = (typeof phones.value)[number]

/** What the keyboard hides of the claim: the part under it, or below a shrunk page. */
function hidden(phone: Phone) {
  const claim = readings[phone.browser.id]?.claim
  if (!claim || !phone.covered) return null
  const top = Math.max(claim.top, phone.visible)
  const bottom = Math.min(claim.bottom, phone.page)
  return bottom > top ? { top, height: bottom - top } : null
}

function verdict(phone: Phone) {
  const reading = readings[phone.browser.id]
  if (!reading) return 'Страница не открылась'
  if (!reading.button) return 'Кнопки на этом экране нет'
  if (reading.button.top >= 0 && reading.button.bottom <= phone.visible) return 'Кнопка видна'
  if (!phone.covered) return 'Кнопка ниже первого экрана'
  return phone.browser.keyboard === 'shrink'
    ? 'Кнопка ниже края, нужна прокрутка'
    : 'Кнопку закрывает клавиатура'
}

const views = computed(() =>
  phones.value.map((phone) => ({ ...phone, hidden: hidden(phone), verdict: verdict(phone) }))
)

/** Open or close the keyboard in one frame: focus its field and tell the page what is covered. */
function applyKeyboard(phone: Phone) {
  const frame = frameOf(phone.browser.id)
  const win = frame?.contentWindow as (Window & { __remeKeyboardLab?: KeyboardLab }) | null
  const doc = frame?.contentDocument
  if (!win || !doc) return
  const field = keyboardOpen.value ? fieldOf(doc) : null
  // Every comparison starts from the first screen, where a visitor taps the field.
  if (field) win.scrollTo({ top: 0, behavior: 'instant' })
  if (field) field.focus({ preventScroll: true })
  else (doc.activeElement as HTMLElement | null)?.blur()
  win.__remeKeyboardLab = {
    cover: phone.browser.keyboard === 'cover' ? phone.covered : 0,
    field,
    off: !adapt.value,
  }
  void nextTick(() => win.visualViewport?.dispatchEvent(new Event('resize')))
}

function onFrameLoad(phone: Phone, event: Event) {
  const doc = (event.target as HTMLIFrameElement).contentDocument
  if (!doc) return
  // A desktop scrollbar would take width from the phone.
  const style = doc.createElement('style')
  style.textContent = 'html { scrollbar-width: none } html::-webkit-scrollbar { display: none }'
  doc.head.append(style)
  applyKeyboard(phone)
}

watch([keyboardOpen, adapt, iphoneId, androidId], () => phones.value.forEach(applyKeyboard), {
  flush: 'post',
})

function restart() {
  keyboardOpen.value = false
  for (const { browser } of phones.value) frameOf(browser.id)?.contentWindow?.location.reload()
}

const stageWidth = ref(1200)
const columns = computed(() => (stageWidth.value >= 1100 ? 4 : stageWidth.value >= 560 ? 2 : 1))
const scale = computed(() => {
  const widest = Math.max(iphone.value.width, android.value.width) + 24
  const gap = 24 * (columns.value - 1)
  return Math.min(1, (stageWidth.value - gap) / (columns.value * widest))
})

let timer: ReturnType<typeof setInterval> | undefined
let observer: ResizeObserver | undefined
onMounted(() => {
  timer = setInterval(measure, 250)
  observer = new ResizeObserver(([entry]) => {
    if (entry) stageWidth.value = entry.contentRect.width
  })
  if (stage.value) observer.observe(stage.value)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(typingTimer)
  observer?.disconnect()
})

const deviceOptions = (list: Device[]) => list.map((d) => ({ value: d.id, label: d.label }))
</script>

<template>
  <main data-surface="admin" class="min-h-dvh bg-canvas py-8 text-ink">
    <div class="mx-auto max-w-frame space-y-6 px-frame-gutter md:px-frame-gutter-wide">
      <header class="space-y-3 border-b border-border pb-5">
        <p class="text-label text-ink-secondary">
          <NuxtLink to="/design-gallery" class="underline underline-offset-4">Компоненты</NuxtLink>
          · Телефоны
        </p>
        <h1 class="text-title font-semibold md:text-title-lg">Телефоны и клавиатура</h1>
        <div class="grid max-w-4xl gap-2 text-body text-ink-secondary md:grid-cols-2 md:gap-6">
          <p>
            <strong class="font-semibold text-ink">Клавиатура поверх страницы</strong> — Safari,
            Telegram на iPhone, Chrome на Android. Окно страницы остаётся прежним, видимая часть над
            клавиатурой короче. Страница добавляет место снизу и поднимает форму с кнопкой.
          </p>
          <p>
            <strong class="font-semibold text-ink">Страница сжимается</strong> — Telegram и
            Instagram на Android. Окно становится ниже. Страница держит прежнюю высоту раскладки,
            чтобы заголовок и форма не прыгали, и поднимает форму.
          </p>
        </div>
      </header>

      <section class="flex flex-wrap items-end gap-x-6 gap-y-4" aria-label="Настройки">
        <div class="w-56">
          <UiInput v-model="slugInput" label="Адрес акции" placeholder="first-visit" />
        </div>
        <div class="w-48">
          <UiSelect v-model="iphoneId" label="iPhone" :options="deviceOptions(IPHONES)" />
        </div>
        <div class="w-48">
          <UiSelect v-model="androidId" label="Android" :options="deviceOptions(ANDROIDS)" />
        </div>
        <UiSwitch v-model="keyboardOpen" label="Клавиатура" />
        <UiSwitch v-model="zones" label="Зоны экрана" />
        <UiSwitch v-model="adapt" label="Подстройка страницы" />
        <UiButton variant="secondary" size="sm" @click="restart">
          <RotateCcw class="size-4" aria-hidden="true" />
          Перезагрузить
        </UiButton>
      </section>

      <ul class="flex flex-wrap gap-x-5 gap-y-2 text-label text-ink-secondary" aria-label="Легенда">
        <li class="flex items-center gap-2"><span class="lab-chip lab-safe" />Безопасная зона</li>
        <li class="flex items-center gap-2">
          <span class="lab-chip lab-bar-chip" />Панель браузера
        </li>
        <li class="flex items-center gap-2"><span class="lab-chip lab-layout" />Окно страницы</li>
        <li class="flex items-center gap-2">
          <span class="lab-chip lab-visible" />Видно над клавиатурой
        </li>
        <li class="flex items-center gap-2">
          <span class="lab-chip lab-hidden" />Скрыто клавиатурой
        </li>
      </ul>

      <div
        ref="stage"
        class="grid justify-center gap-6"
        :style="{ gridTemplateColumns: `repeat(${columns}, max-content)` }"
      >
        <figure v-for="phone in views" :key="phone.browser.id" class="space-y-3">
          <figcaption class="flex items-baseline justify-between gap-3">
            <span class="text-body font-semibold">{{ phone.browser.name }}</span>
            <span class="text-label text-ink-secondary">
              {{ phone.browser.keyboard === 'cover' ? 'поверх страницы' : 'сжимает страницу' }}
            </span>
          </figcaption>
          <div
            :style="{
              width: (phone.device.width + 24) * scale + 'px',
              height: (phone.device.height + 24) * scale + 'px',
            }"
          >
            <div
              class="lab-device"
              :class="[`lab-device--${phone.browser.platform}`, { 'lab-zones': zones }]"
              :style="{
                width: phone.device.width + 24 + 'px',
                height: phone.device.height + 24 + 'px',
                transform: `scale(${scale})`,
              }"
            >
              <div class="lab-screen">
                <div class="lab-status" :style="{ height: phone.device.status + 'px' }">
                  <span>9:41</span>
                  <span v-if="phone.device.notch !== 'none'" :class="`lab-${phone.device.notch}`" />
                </div>
                <div
                  v-if="phone.browser.top"
                  class="lab-browser"
                  :style="{ height: phone.browser.top + 'px' }"
                >
                  <span v-if="phone.browser.id === 'chrome'" class="lab-address">
                    wheel.reme-clinic.ru
                  </span>
                  <template v-else>
                    <span>Закрыть</span><strong>Re’Me Clinic</strong><span>···</span>
                  </template>
                </div>
                <div class="lab-viewport" :style="{ height: phone.page + 'px' }">
                  <iframe
                    v-if="src"
                    :key="src + phone.browser.id + phone.device.id"
                    :data-browser="phone.browser.id"
                    :src="src"
                    :title="`Страница акции: ${phone.browser.name}`"
                    class="lab-frame"
                    :style="{ height: phone.frame + 'px' }"
                    @load="onFrameLoad(phone, $event)"
                  />
                  <template v-if="zones">
                    <span class="lab-zone lab-zone--layout" :style="{ height: phone.frame + 'px' }">
                      <span class="lab-tag">Окно {{ phone.device.width }} × {{ phone.frame }}</span>
                    </span>
                    <span
                      v-if="phone.covered"
                      class="lab-zone lab-zone--visible"
                      :style="{ height: phone.visible + 'px' }"
                    >
                      <span class="lab-tag">Видно {{ phone.visible }}</span>
                    </span>
                    <span
                      v-if="phone.hidden"
                      class="lab-zone lab-zone--hidden"
                      :style="{ top: phone.hidden.top + 'px', height: phone.hidden.height + 'px' }"
                    />
                  </template>
                </div>
                <div
                  v-if="phone.browser.bottom"
                  class="lab-browser lab-browser--bottom"
                  :style="{ height: phone.browser.bottom + 'px' }"
                >
                  <span class="lab-address">wheel.reme-clinic.ru</span>
                </div>
                <div class="lab-home" :style="{ height: phone.device.home + 'px' }">
                  <span v-if="phone.device.home" />
                </div>
                <div
                  v-if="keyboardOpen"
                  class="lab-keyboard"
                  :style="{
                    height: phone.device.keyboard + 'px',
                    paddingBottom: phone.device.home + 8 + 'px',
                  }"
                  aria-hidden="true"
                >
                  <div class="lab-suggest">
                    <span>Номер</span><span>телефона</span><span>Готово</span>
                  </div>
                  <div class="lab-keys">
                    <div v-for="(row, index) in KEY_ROWS" :key="index" class="lab-row">
                      <span
                        v-for="key in row"
                        :key="key"
                        class="lab-key"
                        :class="{ 'lab-key--wide': key.length > 1 }"
                        >{{ key.length > 3 ? '' : key }}</span
                      >
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <p class="text-label text-ink-secondary">
            Страница {{ phone.device.width }} × {{ phone.page }}
            <template v-if="phone.covered"> · видно {{ phone.visible }}</template>
            <br />
            <span class="font-medium text-ink">{{ phone.verdict }}</span>
          </p>
        </figure>
      </div>

      <p class="max-w-3xl text-label text-ink-secondary">
        Размеры панелей и клавиатуры примерные. Рамка показывает раскладку, а не сенсорный режим:
        наведение работает как у мыши, а форма во фрейме после ошибки ставит фокус без прокрутки,
        как в блоке Tilda. Все телефоны работают с одной базой разработки: после сертификата
        страница помнит гостя, начните заново в приватном окне.
      </p>
    </div>
  </main>
</template>

<style scoped>
.lab-device {
  --safe: #f59e0b;
  --layout: #2563eb;
  --visible: #0d9488;
  --hidden: #dc2626;
  transform-origin: top left;
  padding: 12px;
  border: 1.5px solid #b9b4aa;
  border-radius: 56px;
  background: #f4f2ee;
  box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
}
.lab-device--android {
  border-radius: 36px;
}
.lab-screen {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  border-radius: 44px;
  background: #fff;
}
.lab-device--android .lab-screen {
  border-radius: 26px;
}
.lab-status {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  padding-inline: 28px;
  font:
    600 14px/1 system-ui,
    sans-serif;
  color: #1f1d1a;
}
.lab-island {
  position: absolute;
  inset-block-start: 11px;
  inset-inline-start: 50%;
  width: 124px;
  height: 36px;
  border-radius: 18px;
  background: #111;
  transform: translateX(-50%);
}
.lab-camera {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #111;
  transform: translate(-50%, -50%);
}
.lab-browser {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-inline: 14px;
  border-block-end: 1px solid #e4e1db;
  background: #f7f6f3;
  font:
    13px/1.2 system-ui,
    sans-serif;
  color: #59554c;
}
.lab-browser strong {
  color: #1f1d1a;
  font-weight: 600;
}
.lab-browser--bottom {
  align-items: flex-start;
  justify-content: center;
  padding-block-start: 10px;
  border-block-start: 1px solid #e4e1db;
  border-block-end: 0;
}
.lab-address {
  flex: 1;
  padding: 9px 14px;
  border-radius: 12px;
  background: #eceae5;
  text-align: center;
}
.lab-viewport {
  position: relative;
  flex: none;
  background: #fafaf9;
}
.lab-frame {
  display: block;
  width: 100%;
  border: 0;
}
.lab-home {
  position: relative;
  flex: none;
}
.lab-home span {
  position: absolute;
  inset-block-end: 8px;
  inset-inline-start: 50%;
  width: 134px;
  height: 5px;
  border-radius: 3px;
  background: #1f1d1a;
  transform: translateX(-50%);
}
.lab-device--android .lab-home span {
  width: 108px;
  height: 4px;
}
.lab-keyboard {
  position: absolute;
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  padding: 6px 4px 0;
  background: #d5d3ce;
  font:
    15px/1 system-ui,
    sans-serif;
  color: #1f1d1a;
  animation: lab-rise 220ms ease-out;
}
.lab-suggest {
  display: flex;
  justify-content: space-around;
  padding-block: 8px 12px;
  color: #59554c;
}
.lab-suggest span:last-child {
  color: #2563eb;
  font-weight: 600;
}
.lab-keys {
  display: grid;
  flex: 1;
  grid-auto-rows: 1fr;
  gap: 10px;
}
.lab-row {
  display: flex;
  justify-content: center;
  gap: 5px;
}
.lab-key {
  display: grid;
  flex: 1;
  max-width: 34px;
  place-items: center;
  border-radius: 6px;
  background: #fff;
  box-shadow: 0 1px 0 rgb(0 0 0 / 0.25);
}
.lab-key--wide {
  max-width: 52px;
  background: #b7b4ad;
}
.lab-row:last-child .lab-key:nth-child(2) {
  flex: 5;
  max-width: none;
  background: #fff;
}
@keyframes lab-rise {
  from {
    transform: translateY(100%);
  }
}

/* Zones: the same colours in the legend and on the phones. */
.lab-zones .lab-status,
.lab-zones .lab-home {
  background: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--safe) 30%, transparent) 0 6px,
    color-mix(in srgb, var(--safe) 12%, transparent) 6px 12px
  );
}
.lab-zones .lab-browser {
  background-color: #e9e7e2;
}
.lab-zone {
  position: absolute;
  inset-inline: 0;
  inset-block-start: 0;
  pointer-events: none;
}
.lab-zone--layout {
  z-index: 1;
  box-shadow: inset 0 0 0 2px var(--layout);
}
.lab-zone--visible {
  z-index: 3;
  background: color-mix(in srgb, var(--visible) 8%, transparent);
  box-shadow: inset 0 0 0 2px var(--visible);
}
.lab-zone--visible .lab-tag {
  inset-block: auto 4px;
  background: var(--visible);
}
.lab-zone--hidden {
  z-index: 3;
  background: repeating-linear-gradient(
    -45deg,
    color-mix(in srgb, var(--hidden) 45%, transparent) 0 6px,
    color-mix(in srgb, var(--hidden) 18%, transparent) 6px 12px
  );
}
.lab-tag {
  position: absolute;
  inset-block-start: 4px;
  inset-inline-end: 4px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--layout);
  font:
    600 11px/1.3 system-ui,
    sans-serif;
  color: #fff;
}
.lab-chip {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 3px;
}
.lab-safe {
  background: color-mix(in srgb, #f59e0b 40%, transparent);
}
.lab-bar-chip {
  background: #e9e7e2;
  box-shadow: inset 0 0 0 1px #c9c5bd;
}
.lab-layout {
  box-shadow: inset 0 0 0 2px #2563eb;
}
.lab-visible {
  background: color-mix(in srgb, #0d9488 15%, transparent);
  box-shadow: inset 0 0 0 2px #0d9488;
}
.lab-hidden {
  background: color-mix(in srgb, #dc2626 45%, transparent);
}

@media (prefers-reduced-motion: reduce) {
  .lab-keyboard {
    animation: none;
  }
}
</style>

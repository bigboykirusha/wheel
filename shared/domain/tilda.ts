const FORWARDED_ATTRIBUTION_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'yclid',
  'rb_clickid',
  '_ym_uid',
] as const

export interface CampaignUrlOptions {
  publicOrigin: string
  slug: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  embed?: boolean
}

export function buildCampaignPublicUrl(opts: CampaignUrlOptions): string {
  const base = opts.publicOrigin.trim().replace(/\/$/, '')
  const url = new URL(`${base}/c/${encodeURIComponent(opts.slug.trim())}`)
  if (opts.embed) url.searchParams.set('embed', '1')
  if (opts.utmSource?.trim()) url.searchParams.set('utm_source', opts.utmSource.trim())
  if (opts.utmMedium?.trim()) url.searchParams.set('utm_medium', opts.utmMedium.trim())
  if (opts.utmCampaign?.trim()) url.searchParams.set('utm_campaign', opts.utmCampaign.trim())
  return url.toString()
}

/**
 * Optional lightweight Tilda T123 / Footer script that forwards incoming ad UTM & click IDs
 * from reme-clinic.ru onto any outbound link pointing to wheel.reme-clinic.ru.
 */
export function buildTildaUtmPassthroughSnippet(publicOrigin: string): string {
  const cleanOrigin = publicOrigin.trim().replace(/\/$/, '')
  const keysJson = JSON.stringify(FORWARDED_ATTRIBUTION_KEYS)
  return `<!-- Re'Me Wheel: автопередача UTM-меток на кнопки акции (блок T123 в подвале сайта) -->
<script>
(function () {
  var wheelOrigin = ${JSON.stringify(cleanOrigin)};
  var keys = ${keysJson};
  var src = new URLSearchParams(window.location.search);
  function decorate() {
    var links = document.querySelectorAll('a[href^="' + wheelOrigin + '"]');
    for (var i = 0; i < links.length; i++) {
      try {
        var u = new URL(links[i].href);
        if (u.origin !== wheelOrigin || (u.pathname !== '/' && !u.pathname.startsWith('/c/'))) continue;
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          if (src.has(key) && !u.searchParams.has(key)) u.searchParams.set(key, src.get(key));
        }
        if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'tilda_site');
        links[i].href = u.toString();
      } catch (e) {}
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate);
  else decorate();
})();
</script>`
}

/**
 * Ready-to-copy Tilda T123 modal popup snippet triggered by any Tilda button with URL `#reme-wheel`.
 * Lazy-loads the iframe only on click (zero impact on Tilda page speed).
 */
export function buildTildaPopupSnippet(params: { publicOrigin: string; slug: string }): string {
  const cleanOrigin = params.publicOrigin.trim().replace(/\/$/, '')
  const baseEmbedUrl = `${cleanOrigin}/c/${encodeURIComponent(params.slug.trim())}?embed=1`
  const keysJson = JSON.stringify(FORWARDED_ATTRIBUTION_KEYS)

  return `<!-- Re'Me Wheel: всплывающее окно по клику на кнопку со ссылкой #reme-wheel (блок T123) -->
<style>
  .reme-whl-modal { position: fixed; inset: 0; margin: auto; box-sizing: border-box; padding: 0; border: 0; width: min(calc(100% - 24px), 1040px); height: min(92dvh, 780px); max-width: none; max-height: none; background: #FAF7F2; border-radius: 18px; overflow: hidden; box-shadow: 0 24px 64px rgba(0,0,0,0.32); }
  .reme-whl-modal::backdrop { background: rgba(24, 21, 18, 0.62); }
  .reme-whl-close { position: absolute; top: 10px; right: 10px; z-index: 2; width: 44px; height: 44px; border-radius: 999px; border: 1px solid rgba(31,29,26,0.16); background: rgba(255,255,255,0.92); color: #1F1D1A; font-size: 20px; line-height: 1; cursor: pointer; }
  .reme-whl-frame { width: 100%; height: 100%; border: 0; display: block; }
  @media (max-width: 640px) { .reme-whl-modal { width: 100%; height: 100dvh; border-radius: 0; } }
</style>
<dialog id="reme-wheel-modal" class="reme-whl-modal" aria-label="Колесо фортуны Re'Me Clinic">
  <button type="button" class="reme-whl-close" aria-label="Закрыть окно" autofocus>&times;</button>
  <iframe id="reme-wheel-iframe" class="reme-whl-frame" title="Колесо фортуны Re'Me Clinic"></iframe>
</dialog>
<script>
(function () {
  var baseUrl = ${JSON.stringify(baseEmbedUrl)};
  var expectedOrigin = ${JSON.stringify(cleanOrigin)};
  var keys = ${keysJson};
  var modal = document.getElementById('reme-wheel-modal');
  var frame = document.getElementById('reme-wheel-iframe');
  var lastTrigger = null;
  var previousOverflow = '';
  if (!modal || !frame) return;

  function buildSrc() {
    var u = new URL(baseUrl);
    var sp = new URLSearchParams(window.location.search);
    for (var i = 0; i < keys.length; i++) {
      if (sp.has(keys[i])) u.searchParams.set(keys[i], sp.get(keys[i]));
    }
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'tilda_popup');
    return u.toString();
  }

  function openWheel(triggerEl) {
    if (modal.open) return;
    if (!modal.showModal) {
      var direct = new URL(buildSrc());
      direct.searchParams.delete('embed');
      window.location.assign(direct);
      return;
    }
    lastTrigger = triggerEl;
    if (!frame.getAttribute('src')) frame.setAttribute('src', buildSrc());
    previousOverflow = document.documentElement.style.overflow;
    modal.showModal();
    document.documentElement.style.overflow = 'hidden';
  }

  modal.querySelector('button').addEventListener('click', function () { modal.close(); });
  modal.addEventListener('close', function () {
    document.documentElement.style.overflow = previousOverflow;
    if (lastTrigger) lastTrigger.focus();
  });

  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[href="#reme-wheel"]');
    if (link) { e.preventDefault(); openWheel(link); }
    if (e.target === modal) modal.close();
  });

  window.addEventListener('message', function (e) {
    if (e.origin !== expectedOrigin || e.source !== frame.contentWindow || !e.data) return;
    if (modal.open && e.data.type === 'reme-wheel:close') modal.close();
  });
})();
</script>`
}

/**
 * Ready-to-copy Tilda T123 inline iframe snippet with automatic height sync (no double scrollbars).
 */
export function buildTildaInlineSnippet(params: { publicOrigin: string; slug: string }): string {
  const cleanOrigin = params.publicOrigin.trim().replace(/\/$/, '')
  const baseEmbedUrl = `${cleanOrigin}/c/${encodeURIComponent(params.slug.trim())}?embed=1`
  const keysJson = JSON.stringify(FORWARDED_ATTRIBUTION_KEYS)

  return `<!-- Re'Me Wheel: встроенный блок внутри страницы Tilda (блок T123) -->
<div style="max-width: 1160px; margin: 0 auto;">
  <iframe
    id="reme-wheel-inline"
    title="Колесо фортуны Re'Me Clinic"
    loading="lazy"
    style="width: 100%; height: 680px; border: 0; border-radius: 18px; display: block;"
  ></iframe>
</div>
<script>
(function () {
  var baseUrl = ${JSON.stringify(baseEmbedUrl)};
  var expectedOrigin = ${JSON.stringify(cleanOrigin)};
  var keys = ${keysJson};
  var frame = document.getElementById('reme-wheel-inline');
  if (!frame) return;
  var u = new URL(baseUrl);
  var sp = new URLSearchParams(window.location.search);
  for (var i = 0; i < keys.length; i++) {
    if (sp.has(keys[i])) u.searchParams.set(keys[i], sp.get(keys[i]));
  }
  if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'tilda_inline');
  window.addEventListener('message', function (e) {
    if (e.origin !== expectedOrigin || e.source !== frame.contentWindow || !e.data) return;
    if (e.data.type === 'reme-wheel:resize' && Number.isFinite(e.data.height) && e.data.height > 0) {
      frame.style.height = Math.ceil(e.data.height) + 'px';
    }
    // A step of the wheel page is out of view and the frame could not scroll this page itself.
    if (e.data.type === 'reme-wheel:reveal' && Number.isFinite(e.data.top) && e.data.top >= 0) {
      var y = frame.getBoundingClientRect().top + Math.min(e.data.top, frame.offsetHeight);
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollBy({ top: y - 72, behavior: calm ? 'auto' : 'smooth' });
    }
  });
  frame.src = u.toString();
})();
</script>`
}

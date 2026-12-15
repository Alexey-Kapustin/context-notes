import { createApp, h } from 'vue'
import FloatingPanel from '@widgets/floating-panel/FloatingPanel.vue'
import css from '@widgets/floating-panel/panel.scss?inline'
import { createPanelController } from '@app/panel/controller'
import { OPEN_PANEL } from '@infrastructure/browser/panel'

const HOST = 'context-notes-panel'
export function mountPanel(): void {
  if (document.getElementById(HOST)) return
  const host = document.createElement('div')
  host.id = HOST
  host.style.cssText =
    'all: initial !important; position:fixed !important; inset:0 !important; z-index:2147483647 !important; pointer-events:none !important; display:block !important;'
  const root = host.attachShadow({ mode: 'closed' })
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  root.adoptedStyleSheets = [sheet]
  const container = document.createElement('div')
  root.append(container)
  document.documentElement.append(host)
  const c = createPanelController()
  createApp({
    render: () =>
      c.ready.value
        ? h(FloatingPanel, {
            panel: c.state.value,
            palette: c.palette.value,
            theme: c.theme.value,
            activation: c.activation.value,
            mode: c.mode.value,
            captureCopies: c.captureCopies.value,
            setCaptureCopies: c.setCaptureCopies,
            context: c.context.value,
            selection: c.selection.value,
            onContextChange: c.chooseContext,
            error: c.error.value,
            updatePanel: c.update,
            onSelect: c.select,
          })
        : null,
  }).mount(container)
  window.navigation?.addEventListener('currententrychange', c.refreshPage)
  window.addEventListener('pageshow', (event) => {
    c.refreshPage()
    if (event.persisted) void c.refresh(true)
  })
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message !== OPEN_PANEL) return
    void c.initialized.then(async () => {
      await c.update({ visibility: 'open' })
      reply({ ok: !c.error.value && c.state.value.visibility === 'open' })
    })
    return true
  })
}

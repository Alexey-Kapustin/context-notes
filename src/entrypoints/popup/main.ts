import { palettes } from '../../entities/settings/palettes'
import { mountPopup } from '@/app'
import { NotesDatabase } from '../../infrastructure/database/schema'
import { readPreferences } from '../../infrastructure/database/settings'
import { watchTheme } from '../../infrastructure/browser/theme'

mountPopup('#app')

const db = new NotesDatabase()
void readPreferences(db)
  .then(({ theme, palette }) => {
    document.documentElement.style.setProperty(
      '--hue',
      String(palettes[palette].hue),
    )
    const listener = watchTheme(
      () => theme,
      (value) => {
        document.documentElement.dataset.theme = value
      },
    )
    window.addEventListener('pagehide', listener.stop, { once: true })
  })
  .catch(console.warn)
  .finally(() => db.close())

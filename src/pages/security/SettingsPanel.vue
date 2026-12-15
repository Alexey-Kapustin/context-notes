<script setup lang="ts">
import ContextTypeSelect from '@features/switch-context/ContextTypeSelect.vue'
import { Field } from '@shared/ui/field'
import { Select } from '@shared/ui/select'
import { Box } from '@shared/ui/box'
import { Button } from '@shared/ui/button'
import { Input } from '@shared/ui/input'
import { onMounted, ref, watch } from 'vue'
import { MAX_WIDTH, MIN_WIDTH } from '@entities/panel'
import { palettes } from '@entities/settings/palettes'
import { type Preferences } from '@entities/settings'

const props = defineProps<{
  preferences: Preferences
  save: (preferences: Preferences) => Promise<void>
  mode: 'new' | 'locked' | 'unlocked'
  exportBackup: () => Promise<string>
  importBackup: (
    archive: string,
    password: string,
  ) => Promise<{ added: number; skipped: number }>
}>()
const form = ref({ ...props.preferences })
watch(
  () => props.preferences,
  (value) => {
    form.value = { ...value }
  },
)
const busy = ref(false)
const status = ref('')
const error = ref('')
const shortcuts = ref<chrome.commands.Command[]>([])
onMounted(async () => {
  try {
    shortcuts.value = (await chrome.commands.getAll()).filter(
      (command) =>
        command.name === 'open-panel' || command.name === 'open-settings',
    )
  } catch (error) {
    console.warn('Context Notes: сочетания клавиш недоступны', error)
  }
})
async function run(action: () => Promise<string>) {
  if (busy.value) return
  busy.value = true
  status.value = ''
  error.value = ''
  try {
    status.value = await action()
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : 'Операцию не удалось завершить.'
  } finally {
    busy.value = false
  }
}
function submitPreferences() {
  void run(async () => {
    await props.save({ ...form.value })
    return 'Настройки сохранены.'
  })
}
function download() {
  void run(async () => {
    const data = await props.exportBackup()
    const url = URL.createObjectURL(
      new Blob([data], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `context-notes-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return 'Копия подготовлена к скачиванию.'
  })
}
function restore(event: SubmitEvent) {
  const element = event.currentTarget as HTMLFormElement
  const fields = new FormData(element)
  const file = fields.get('archive')
  const password = String(fields.get('password') ?? '')
  if (!(file instanceof File) || !file.size || !password) return
  element.reset()
  void run(async () => {
    const { added, skipped } = await props.importBackup(
      await file.text(),
      password,
    )
    return `Импорт завершён. Добавлено заметок: ${added}. Уже были в базе: ${skipped}.`
  })
}
async function configureShortcuts() {
  try {
    await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
  } catch {
    error.value = 'Откройте chrome://extensions/shortcuts в адресной строке.'
  }
}
</script>

<template>
  <Box as="section">
    <h2>Интерфейс и блокировка</h2>
    <form @submit.prevent="submitPreferences">
      <fieldset :disabled="busy" class="preferences-fields">
        <Field label="Тема">
          <Select v-model="form.theme">
            <option value="system">Системная</option>
            <option value="light">Светлая</option>
            <option value="dark">Тёмная</option>
          </Select>
        </Field>
        <Field label="Цвет темы">
          <Select v-model="form.palette">
            <option v-for="(color, key) in palettes" :key="key" :value="key">
              {{ color.label }}
            </option>
          </Select>
        </Field>
        <Field label="Блокировка через, мин">
          <Input
            v-model.number="form.idleMinutes"
            type="number"
            min="1"
            max="240"
            required
          />
        </Field>
        <Field label="Ширина панели, пиксели">
          <Input
            v-model.number="form.width"
            type="number"
            :min="MIN_WIDTH"
            :max="MAX_WIDTH"
            required
          />
        </Field>
        <Field label="Сторона панели">
          <Select v-model="form.side">
            <option value="left">Слева</option>
            <option value="right">Справа</option>
          </Select>
        </Field>
        <Field label="Контекст по умолчанию">
          <ContextTypeSelect v-model="form.defaultContext" />
        </Field>
        <Field v-if="form.defaultContext === 'custom'" label="Название группы">
          <Input v-model.trim="form.defaultGroup" required maxlength="100" />
        </Field>
        <p class="context-hint">
          Контекст применяется ко всем вкладкам, где вы ещё не выбрали другой
          вручную.
        </p>
        <Button type="submit">Сохранить настройки</Button>
      </fieldset>
    </form>
  </Box>
  <Box as="section" compact>
    <h2>Горячие клавиши</h2>
    <dl v-if="shortcuts.length" class="shortcuts">
      <div v-for="command in shortcuts" :key="command.name">
        <dt>{{ command.description }}</dt>
        <dd>
          <kbd>{{ command.shortcut || 'Не назначено' }}</kbd>
        </dd>
      </div>
    </dl>
    <Button @click="configureShortcuts"> Настроить в Chrome </Button>
  </Box>
  <Box as="section" compact>
    <h2>Резервная копия</h2>
    <p class="description">
      Копия содержит заметки, контексты и настройки. Для восстановления нужен
      мастер-пароль, действовавший на момент экспорта.
    </p>
    <p v-if="mode === 'locked'" class="backup-lock-hint">
      Разблокируйте хранилище для экспорта или импорта.
    </p>
    <Button v-if="mode === 'unlocked'" :disabled="busy" @click="download">
      Экспортировать копию
    </Button>
    <form v-if="mode !== 'locked'" :key="mode" @submit.prevent="restore">
      <fieldset :disabled="busy" class="restore-fields">
        <p class="description">
          Импорт добавляет заметки и применяет настройки из копии. При конфликте
          версий изменения отменяются.
        </p>
        <Field label="Файл копии">
          <input
            name="archive"
            type="file"
            accept=".json,application/json"
            required
          />
        </Field>
        <Field label="Пароль копии" class="backup-password">
          <input name="password" type="password" autocomplete="off" required />
        </Field>
        <Button type="submit">Импортировать копию</Button>
      </fieldset>
    </form>
  </Box>
  <p v-if="busy" role="status">Обработка…</p>
  <p v-else-if="status" role="status">{{ status }}</p>
  <p v-if="error" role="alert">{{ error }}</p>
</template>

<style scoped>
h2 {
  font-size: 1.25rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.preferences-fields {
  display: grid;
  gap: 0.75rem;
}

@media (min-width: 40rem) {
  .preferences-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.preferences-fields > button {
  justify-self: start;
}

.context-hint {
  align-self: end;
}

.context-hint,
.description {
  color: var(--color-muted-foreground);
}

.context-hint,
.description,
.shortcuts,
.backup-lock-hint {
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.shortcuts > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
}

.shortcuts kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: inherit;
}

.shortcuts > :not(:last-child) {
  margin-block-end: 0.5rem;
}

.restore-fields > :not(:last-child) {
  margin-block-end: 0.75rem;
}

.backup-password {
  display: block;
}
</style>

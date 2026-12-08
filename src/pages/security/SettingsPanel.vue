<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { MAX_WIDTH, MIN_WIDTH } from '../../entities/panel'
import { palettes } from '../../entities/settings/palettes'
import { type Preferences } from '../../entities/settings'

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
  <section class="space-y-4 rounded-xl border border-secondary p-5">
    <h2 class="text-xl font-medium">Интерфейс и блокировка</h2>
    <form @submit.prevent="submitPreferences">
      <fieldset :disabled="busy" class="grid gap-3 sm:grid-cols-2">
        <label
          >Тема
          <select v-model="form.theme">
            <option value="system">Системная</option>
            <option value="light">Светлая</option>
            <option value="dark">Тёмная</option>
          </select>
        </label>
        <label
          >Цвет темы
          <select v-model="form.palette">
            <option v-for="(color, key) in palettes" :key="key" :value="key">
              {{ color.label }}
            </option>
          </select>
        </label>
        <label
          >Блокировка через, мин
          <input
            v-model.number="form.idleMinutes"
            type="number"
            min="1"
            max="240"
            required
          />
        </label>
        <label
          >Ширина панели, пиксели
          <input
            v-model.number="form.width"
            type="number"
            :min="MIN_WIDTH"
            :max="MAX_WIDTH"
            required
          />
        </label>
        <label
          >Сторона панели
          <select v-model="form.side">
            <option value="left">Слева</option>
            <option value="right">Справа</option>
          </select>
        </label>
        <label
          >Контекст по умолчанию
          <select v-model="form.defaultContext">
            <option value="page">Страница</option>
            <option value="domain">Домен</option>
            <option value="global">Все сайты</option>
            <option value="custom">Группа</option>
          </select>
        </label>
        <label v-if="form.defaultContext === 'custom'"
          >Название группы
          <input v-model.trim="form.defaultGroup" required maxlength="100" />
        </label>
        <p class="self-end text-sm text-muted-foreground">
          Контекст применяется ко всем вкладкам, где вы ещё не выбрали другой
          вручную.
        </p>
        <button class="justify-self-start">Сохранить настройки</button>
      </fieldset>
    </form>
  </section>
  <section class="space-y-3 rounded-xl border border-secondary p-5">
    <h2 class="text-xl font-medium">Горячие клавиши</h2>
    <dl v-if="shortcuts.length" class="space-y-2 text-sm">
      <div
        v-for="command in shortcuts"
        :key="command.name"
        class="flex flex-wrap justify-between gap-2"
      >
        <dt>{{ command.description }}</dt>
        <dd>
          <kbd>{{ command.shortcut || 'Не назначено' }}</kbd>
        </dd>
      </div>
    </dl>
    <button type="button" @click="configureShortcuts">
      Настроить в Chrome
    </button>
  </section>
  <section class="space-y-3 rounded-xl border border-secondary p-5">
    <h2 class="text-xl font-medium">Резервная копия</h2>
    <p class="text-sm text-muted-foreground">
      Копия содержит заметки, контексты и настройки. Для восстановления нужен
      мастер-пароль, действовавший на момент экспорта.
    </p>
    <p v-if="mode === 'locked'" class="text-sm">
      Разблокируйте хранилище для экспорта или импорта.
    </p>
    <button
      v-if="mode === 'unlocked'"
      type="button"
      :disabled="busy"
      @click="download"
    >
      Экспортировать копию
    </button>
    <form v-if="mode !== 'locked'" :key="mode" @submit.prevent="restore">
      <fieldset :disabled="busy" class="space-y-3">
        <p class="text-sm text-muted-foreground">
          Импорт добавляет заметки и применяет настройки из копии. При конфликте
          версий изменения отменяются.
        </p>
        <label
          >Файл копии
          <input
            name="archive"
            type="file"
            accept=".json,application/json"
            required
        /></label>
        <label class="block"
          >Пароль копии
          <input name="password" type="password" autocomplete="off" required
        /></label>
        <button>Импортировать копию</button>
      </fieldset>
    </form>
  </section>
  <p v-if="busy" role="status">Обработка…</p>
  <p v-else-if="status" role="status">{{ status }}</p>
  <p v-if="error" role="alert">{{ error }}</p>
</template>

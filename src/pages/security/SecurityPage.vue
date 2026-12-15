<script setup lang="ts">
import type { Preferences } from '@entities/settings'
import SettingsPanel from '@pages/security/SettingsPanel.vue'
import { ref, watch } from 'vue'
import type { VaultState } from '@infrastructure/crypto/vault'
const props = defineProps<{
  state: VaultState | 'waiting' | 'error'
  formVersion: number
  error: string
  preferences: Preferences
  savePreferences: (preferences: Preferences) => Promise<void>
  exportBackup: () => Promise<string>
  importBackup: (
    archive: string,
    password: string,
  ) => Promise<{ added: number; skipped: number }>
  create: (password: string) => Promise<void>
  unlock: (password: string) => Promise<void>
  change: (old: string, password: string) => Promise<void>
  lock: () => void
}>()
const changing = ref(false)
const busy = ref(false)
const message = ref('')
watch(
  () => props.formVersion,
  () => {
    changing.value = false
    message.value = ''
  },
)
async function submit(event: SubmitEvent) {
  if (busy.value) return
  const form = event.currentTarget as HTMLFormElement
  const fields = new FormData(form)
  const value = (name: string) => String(fields.get(name) ?? '')
  const password = value('password'),
    old = value('old')
  if (props.state !== 'locked' && password !== value('confirm')) {
    message.value = 'Пароли не совпадают.'
    return
  }
  form.reset()
  for (const name of ['password', 'old', 'confirm']) fields.delete(name)
  busy.value = true
  message.value = ''
  try {
    if (props.state === 'new') await props.create(password)
    else if (props.state === 'locked') await props.unlock(password)
    else await props.change(old, password)
  } catch (error) {
    message.value = error instanceof Error ? error.message : 'Ошибка хранилища.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="mx-auto max-w-xl space-y-4 px-6 py-12">
    <p class="text-sm text-muted-foreground">Context Notes</p>
    <h1 class="mt-1 mb-6 text-3xl font-semibold">Настройки</h1>
    <p v-if="state === 'waiting'" role="status">
      Ожидание доступа к хранилищу. Если открыта другая вкладка безопасности,
      закройте её.
    </p>
    <p v-else-if="state === 'error'" role="alert">{{ error }}</p>
    <section v-else class="space-y-4 rounded-xl border border-secondary p-5">
      <h2 class="text-xl font-medium">
        {{
          state === 'new'
            ? 'Мастер-пароль для зашифрованных заметок'
            : state === 'locked'
              ? 'Хранилище заблокировано'
              : changing
                ? 'Смена мастер-пароля'
                : 'Хранилище разблокировано'
        }}
      </h2>
      <p v-if="state === 'unlocked'" class="text-sm text-muted-foreground">
        Сессия завершится при закрытии этой вкладки или после
        {{ preferences.idleMinutes }} мин бездействия.
      </p>
      <form
        v-if="state !== 'unlocked' || changing"
        :key="formVersion"
        class="space-y-4"
        @submit.prevent="submit"
      >
        <label v-if="changing" class="block"
          >Текущий пароль<input
            name="old"
            type="password"
            autocomplete="current-password"
            required
        /></label>
        <label class="block"
          >{{ changing ? 'Новый пароль' : 'Мастер-пароль'
          }}<input
            name="password"
            type="password"
            :autocomplete="
              state === 'locked' ? 'current-password' : 'new-password'
            "
            required
        /></label>
        <label v-if="state !== 'locked'" class="block"
          >Повторите пароль<input
            name="confirm"
            type="password"
            autocomplete="new-password"
            required
        /></label>
        <button :disabled="busy">
          {{
            busy
              ? 'Обработка…'
              : state === 'new'
                ? 'Создать пароль'
                : state === 'locked'
                  ? 'Разблокировать'
                  : 'Сохранить новый пароль'
          }}
        </button>
        <button
          v-if="changing"
          type="button"
          :disabled="busy"
          @click="changing = false"
        >
          Отмена
        </button>
      </form>
      <div v-if="state === 'unlocked'" class="flex flex-wrap gap-2">
        <button v-if="!changing" @click="changing = true">Сменить пароль</button
        ><button @click="lock">Заблокировать</button>
      </div>
      <p v-if="message" role="alert">{{ message }}</p>
    </section>
    <SettingsPanel
      v-if="state !== 'waiting' && state !== 'error'"
      :mode="state"
      :preferences="preferences"
      :save="savePreferences"
      :export-backup="exportBackup"
      :import-backup="importBackup"
    />
  </main>
</template>
<style>
main input,
main select {
  display: block;
  width: 100%;
  margin-top: 0.25rem;
  padding: 0.45rem 0.65rem;
  background: var(--color-background);
  border: 1px solid var(--color-input-border);
  border-radius: 0.35rem;
}
main button {
  padding: 0.45rem 0.75rem;
  border-radius: 0.35rem;
  background: var(--color-secondary);
  cursor: pointer;
}
main button:disabled {
  opacity: 0.6;
}
</style>

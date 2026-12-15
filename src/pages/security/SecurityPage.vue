<script setup lang="ts">
import { Field } from '@shared/ui/field'
import { Box } from '@shared/ui/box'
import { Button } from '@shared/ui/button'
import type { Preferences } from '@entities/settings'
import SettingsPanel from '@pages/security/SettingsPanel.vue'
import { computed, ref, watch } from 'vue'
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
const vaultTitle = computed(() => {
  if (props.state === 'new') return 'Мастер-пароль для зашифрованных заметок'
  if (props.state === 'locked') return 'Хранилище заблокировано'
  if (changing.value) return 'Смена мастер-пароля'
  return 'Хранилище разблокировано'
})
const submitLabel = computed(() => {
  if (busy.value) return 'Обработка…'
  if (props.state === 'new') return 'Создать пароль'
  if (props.state === 'locked') return 'Разблокировать'
  return 'Сохранить новый пароль'
})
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
  <main class="security-page">
    <p class="description">Context Notes</p>
    <h1>Настройки</h1>
    <p v-if="state === 'waiting'" role="status">
      Ожидание доступа к хранилищу. Если открыта другая вкладка безопасности,
      закройте её.
    </p>
    <p v-else-if="state === 'error'" role="alert">{{ error }}</p>
    <Box v-else as="section">
      <h2>{{ vaultTitle }}</h2>
      <p v-if="state === 'unlocked'" class="description">
        Сессия завершится при закрытии этой вкладки или после
        {{ preferences.idleMinutes }} мин бездействия.
      </p>
      <form
        v-if="state !== 'unlocked' || changing"
        :key="formVersion"
        @submit.prevent="submit"
      >
        <Field v-if="changing" label="Текущий пароль">
          <input
            name="old"
            type="password"
            autocomplete="current-password"
            required
          />
        </Field>
        <Field :label="changing ? 'Новый пароль' : 'Мастер-пароль'">
          <input
            name="password"
            type="password"
            :autocomplete="
              state === 'locked' ? 'current-password' : 'new-password'
            "
            required
          />
        </Field>
        <Field v-if="state !== 'locked'" label="Повторите пароль">
          <input
            name="confirm"
            type="password"
            autocomplete="new-password"
            required
          />
        </Field>
        <Button type="submit" :disabled="busy">
          {{ submitLabel }}
        </Button>
        <Button v-if="changing" :disabled="busy" @click="changing = false">
          Отмена
        </Button>
      </form>
      <div v-if="state === 'unlocked'" class="vault-actions">
        <Button v-if="!changing" @click="changing = true">Сменить пароль</Button
        ><Button @click="lock">Заблокировать</Button>
      </div>
      <p v-if="message" role="alert">{{ message }}</p>
    </Box>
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
<style lang="scss" scoped>
$control-radius: 0.35rem;

.security-page {
  max-width: 36rem;
  margin-inline: auto;
  padding: 3rem 1.5rem;
}

.security-page > :deep(:where(:not(h1, :last-child))),
form > :not(:last-child) {
  margin-block-end: 1rem;
}

h1 {
  margin-block: 0.25rem 1.5rem;
  font-size: 1.875rem;
  line-height: 2.25rem;
  font-weight: 600;
}

h2 {
  font-size: 1.25rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.description {
  color: var(--color-muted-foreground);
  font-size: 0.875rem;
  line-height: 1.25rem;
}

form > label {
  display: block;
}

.vault-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.security-page :deep(input),
.security-page :deep(select) {
  display: block;
  width: 100%;
  margin-top: 0.25rem;
  padding: 0.45rem 0.65rem;
  background: var(--color-background);
  border: 1px solid var(--color-input-border);
  border-radius: $control-radius;
}
.security-page :deep(button) {
  padding: 0.45rem 0.75rem;
  border-radius: $control-radius;
  background: var(--color-secondary);
  cursor: pointer;
}
.security-page :deep(button:disabled) {
  opacity: 0.6;
}
</style>

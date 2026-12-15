<script setup lang="ts">
import { ref } from 'vue'
import { openActivePanel } from '@infrastructure/browser/panel'
import { openSecurity, lockSecurity } from '@infrastructure/browser/security'
async function security(action: 'open' | 'lock') {
  try {
    if (action === 'open') {
      await openSecurity()
      window.close()
    } else {
      await lockSecurity()
      status.value = 'Хранилище заблокировано.'
    }
  } catch {
    status.value = 'Не удалось выполнить действие.'
  }
}
import manifest from '@root/manifest.json'
import { Badge } from '@shared/ui/badge'
import { Button } from '@shared/ui/button'

const status = ref('')
async function open() {
  try {
    await openActivePanel()
    window.close()
  } catch {
    status.value =
      'Откройте обычную HTTP(S)-страницу. Если расширение обновилось, перезагрузите вкладку.'
  }
}
</script>

<template>
  <main class="w-80 space-y-4 p-6">
    <Badge variant="secondary">Версия {{ manifest.version }}</Badge>
    <h1 class="text-2xl font-semibold tracking-tight">Context Notes</h1>
    <Button class="rounded-md bg-secondary px-3 py-2 font-medium" @click="open">
      Открыть панель
    </Button>
    <div class="flex gap-4 text-sm">
      <Button @click="security('open')">Настройки</Button
      ><Button @click="security('lock')">Заблокировать</Button>
    </div>
    <p
      v-if="status"
      role="status"
      class="text-sm leading-6 text-muted-foreground"
    >
      {{ status }}
    </p>
  </main>
</template>

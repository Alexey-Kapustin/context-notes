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
  <main>
    <Badge variant="secondary">Версия {{ manifest.version }}</Badge>
    <h1>Context Notes</h1>
    <Button class="open-panel" @click="open"> Открыть панель </Button>
    <div class="actions">
      <Button @click="security('open')">Настройки</Button
      ><Button @click="security('lock')">Заблокировать</Button>
    </div>
    <p v-if="status" role="status">
      {{ status }}
    </p>
  </main>
</template>

<style scoped>
main {
  width: 20rem;
  padding: 1.5rem;
}

main > :not(:last-child) {
  margin-block-end: 1rem;
}

h1 {
  font-size: 1.5rem;
  line-height: 2rem;
  font-weight: 600;
  letter-spacing: -0.025em;
}

.open-panel {
  padding: 0.5rem 0.75rem;
  border-radius: 0.375rem;
  background: var(--color-secondary);
  font-weight: 500;
}

.actions {
  display: flex;
  gap: 1rem;
  font-size: 0.875rem;
  line-height: 1.25rem;
}

p {
  color: var(--color-muted-foreground);
  font-size: 0.875rem;
  line-height: 1.5rem;
}
</style>

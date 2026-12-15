<script setup lang="ts">
import { Button } from '@shared/ui/button'
import { Field } from '@shared/ui/field'
import { Input } from '@shared/ui/input'
import { Select } from '@shared/ui/select'
import { computed, defineAsyncComponent, h } from 'vue'
import {
  ArrowLeft,
  ClipboardPlus,
  Copy,
  Plus,
  LockKeyhole,
  Search,
  Star,
  Trash2,
  NotebookPen,
  ShieldCheck,
} from '@lucide/vue'
import { useNotesWorkspace } from '@widgets/notes-workspace/hooks/useNotesWorkspace'

const RichEditor = defineAsyncComponent({
  loader: () => import('@features/edit-note/RichEditor.vue'),
  loadingComponent: () => h('p', { role: 'status' }, 'Загрузка редактора…'),
  errorComponent: () =>
    h('p', { role: 'alert', class: 'error' }, 'Не удалось загрузить редактор'),
})

const {
  model,
  encrypted,
  deleting,
  tagText,
  copyStatus,
  captureCopies,
  requestingClipboardPermission,
  captureError,
  toggleCaptureCopies,
  changeTags,
  copyNote,
  openSecurity,
} = useNotesWorkspace()
const {
  unlocked,
  active,
  search,
  tag,
  tags,
  favorites,
  busy,
  error,
  status,
  selected,
  filtered,
  notes,
} = model

const saveStatusText = computed(() => {
  if (status.value === 'saving') return 'Сохранение…'
  if (status.value === 'error') return 'Ошибка сохранения'
  return 'Сохранено'
})

const emptyListText = computed(() => {
  if (busy.value) return 'Загрузка…'
  if (notes.value.length) return 'Совпадений нет'
  return 'В этом контексте пока нет заметок'
})
</script>
<template>
  <main>
    <div v-if="!unlocked && !encrypted" role="status">
      Подключение к открытым заметкам…
    </div>
    <div v-else-if="!unlocked" class="locked">
      <LockKeyhole class="lock-icon" />
      <h1>Хранилище закрыто</h1>
      <p>Разблокируйте заметки на вкладке безопасности.</p>
      <Button variant="primary" @click="openSecurity">
        Открыть безопасность
      </Button>
    </div>
    <template v-else-if="selected">
      <div class="bar">
        <Button variant="ghost" :disabled="busy" @click="model.back">
          <ArrowLeft />К списку
        </Button>
        <span class="save" role="status">{{ saveStatusText }}</span>
      </div>
      <div class="edit-title">
        <Input
          aria-label="Заголовок"
          placeholder="Без названия"
          :model-value="selected.title"
          @update:model-value="model.edit({ title: $event })"
        />
        <Button
          aria-label="Избранное"
          title="Избранное"
          :aria-pressed="selected.isFavorite"
          @click="model.edit({ isFavorite: !selected.isFavorite })"
        >
          <Star />
        </Button>
      </div>
      <RichEditor
        :key="selected.id"
        :value="selected.content"
        @change="model.edit({ content: $event })"
      />
      <Field label="Теги" class="tag-input">
        <Input
          v-model="tagText"
          placeholder="Через запятую"
          @input="changeTags"
        />
      </Field>
      <div
        v-if="deleting"
        class="confirm"
        role="group"
        aria-label="Подтверждение удаления"
      >
        <span>Удалить заметку?</span>
        <div class="confirm-actions">
          <Button :disabled="busy" @click="model.remove">Удалить</Button>
          <Button @click="deleting = false">Отмена</Button>
        </div>
      </div>
      <Button v-else variant="ghost" class="danger" @click="deleting = true">
        <Trash2 />Удалить заметку
      </Button>
    </template>
    <template v-else>
      <div class="bar">
        <h1>
          Заметки <small>{{ notes.length }}</small>
        </h1>
        <div class="note-list-actions">
          <Button
            role="checkbox"
            aria-label="Сохранять системный буфер обмена в открытые заметки текущего контекста"
            :aria-checked="captureCopies?.enabled ?? false"
            :disabled="
              !captureCopies ||
              captureCopies.saving ||
              requestingClipboardPermission
            "
            :title="
              captureCopies?.enabled
                ? 'Выключить сохранение из системного буфера обмена'
                : 'Сохранять текст из системного буфера в открытые заметки текущего контекста'
            "
            @click="toggleCaptureCopies"
          >
            <ClipboardPlus aria-hidden="true" />
          </Button>
          <Button variant="primary" :disabled="busy" @click="model.create">
            <Plus />Создать
          </Button>
        </div>
      </div>
      <p v-if="captureError" class="error" role="alert">{{ captureError }}</p>
      <div class="filters">
        <label class="search"
          ><Search /><Input
            v-model="search"
            aria-label="Поиск заметок"
            placeholder="Найти заметку"
        /></label>
        <Button
          aria-label="Только избранные"
          title="Только избранные"
          :aria-pressed="favorites"
          @click="favorites = !favorites"
        >
          <Star />
        </Button>
      </div>
      <Field v-if="tags.length" label="Тег" class="tag-filter">
        <Select v-model="tag">
          <option value="">Все теги</option>
          <option v-for="t in tags" :key="t" :value="t">{{ t }}</option>
        </Select>
      </Field>
      <ul v-if="filtered.length" class="list">
        <li v-for="n in filtered" :key="n.id">
          <Button class="note-open" :disabled="busy" @click="active = n.id">
            <strong>{{ n.title || 'Без названия' }}</strong>
            <span v-if="n.content" class="preview">{{
              model.previewText(n)
            }}</span><small v-if="n.tags.length">{{
              n.tags.join(' · ')
            }}</small>
          </Button>
          <Button
            class="note-action"
            aria-label="Избранное"
            title="Избранное"
            :aria-pressed="n.isFavorite"
            :disabled="busy"
            @click="model.edit({ isFavorite: !n.isFavorite }, n.id)"
          >
            <Star />
          </Button>
          <Button
            class="note-action"
            aria-label="Скопировать текст заметки"
            title="Скопировать текст заметки"
            :disabled="busy"
            @click="copyNote(n.content)"
          >
            <Copy />
          </Button>
        </li>
      </ul>
      <div v-else class="empty">
        <NotebookPen />
        <p>{{ emptyListText }}</p>
      </div>
      <p class="copy-status" role="status">{{ copyStatus }}</p>
    </template>
    <div v-if="error" role="alert" class="error">
      {{ error }}
      <Button v-if="unlocked && !selected" @click="model.load">
        Повторить
      </Button>
    </div>
    <footer v-if="unlocked">
      <Button @click="openSecurity"><ShieldCheck />Безопасность</Button
      ><Button v-if="encrypted" @click="model.lock">
        <LockKeyhole />Заблокировать
      </Button>
    </footer>
  </main>
</template>

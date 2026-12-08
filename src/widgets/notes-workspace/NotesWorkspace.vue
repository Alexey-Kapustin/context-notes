<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import {
  ArrowLeft,
  Plus,
  LockKeyhole,
  Search,
  Star,
  Trash2,
  NotebookPen,
  ShieldCheck,
} from '@lucide/vue'
import RichEditor from '../../features/edit-note/RichEditor.vue'
import { documentText } from '../../features/edit-note/document'
import { connectWorkspace } from '../../infrastructure/messaging/workspace-client'
import { workspace } from './model'
const encrypted = new URLSearchParams(location.search).has('encrypted')
const model = workspace((command) => client.request(command))
const client = connectWorkspace((event) => model.receive(event))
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
const deleting = ref(false),
  tagText = ref('')
watch(active, () => {
  deleting.value = false
  tagText.value = selected.value?.tags.join(', ') ?? ''
})
function changeTags() {
  model.edit({
    tags: [
      ...new Set(
        tagText.value
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ],
  })
}
onBeforeUnmount(() => client.close())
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
      <button class="primary" @click="client.security">
        Открыть безопасность
      </button>
    </div>
    <template v-else-if="selected">
      <div class="bar">
        <button class="text-btn" :disabled="busy" @click="model.back">
          <ArrowLeft />К списку
        </button>
        <span class="save" role="status">{{
          status === 'saving'
            ? 'Сохранение…'
            : status === 'error'
              ? 'Ошибка сохранения'
              : 'Сохранено'
        }}</span>
      </div>
      <div class="edit-title">
        <input
          aria-label="Заголовок"
          placeholder="Без названия"
          :value="selected.title"
          @input="
            model.edit({ title: ($event.target as HTMLInputElement).value })
          "
        />
        <button
          aria-label="Избранное"
          title="Избранное"
          :aria-pressed="selected.isFavorite"
          @click="model.edit({ isFavorite: !selected.isFavorite })"
        >
          <Star />
        </button>
      </div>
      <RichEditor
        :key="selected.id"
        :value="selected.content"
        @change="model.edit({ content: $event })"
      />
      <label class="tag-input"
        >Теги<input
          v-model="tagText"
          placeholder="Через запятую"
          @input="changeTags"
      /></label>
      <div
        v-if="deleting"
        class="confirm"
        role="group"
        aria-label="Подтверждение удаления"
      >
        Удалить заметку?<button :disabled="busy" @click="model.remove">
          Удалить</button
        ><button @click="deleting = false">Отмена</button>
      </div>
      <button v-else class="text-btn danger" @click="deleting = true">
        <Trash2 />Удалить заметку
      </button>
    </template>
    <template v-else>
      <div class="bar">
        <h1>
          Заметки <small>{{ notes.length }}</small>
        </h1>
        <button class="primary" :disabled="busy" @click="model.create">
          <Plus />Создать
        </button>
      </div>
      <div class="filters">
        <label class="search"
          ><Search /><input
            v-model="search"
            aria-label="Поиск заметок"
            placeholder="Найти заметку"
        /></label>
        <button
          aria-label="Только избранные"
          title="Только избранные"
          :aria-pressed="favorites"
          @click="favorites = !favorites"
        >
          <Star />
        </button>
      </div>
      <label v-if="tags.length" class="tag-filter"
        >Тег<select v-model="tag">
          <option value="">Все теги</option>
          <option v-for="t in tags" :key="t">{{ t }}</option>
        </select></label
      >
      <ul v-if="filtered.length" class="list">
        <li v-for="n in filtered" :key="n.id">
          <button :disabled="busy" @click="active = n.id">
            <strong
              >{{ n.title || 'Без названия' }} <Star v-if="n.isFavorite"
            /></strong>
            <span v-if="n.content" class="preview">{{
              documentText(n.content)
            }}</span><small v-if="n.tags.length">{{
              n.tags.join(' · ')
            }}</small>
          </button>
        </li>
      </ul>
      <div v-else class="empty">
        <NotebookPen />
        <p>
          {{
            busy
              ? 'Загрузка…'
              : notes.length
                ? 'Совпадений нет'
                : 'В этом контексте пока нет заметок'
          }}
        </p>
      </div>
    </template>
    <div v-if="error" role="alert" class="error">
      {{ error }}
      <button v-if="unlocked && !selected" @click="model.load">
        Повторить
      </button>
    </div>
    <footer v-if="unlocked">
      <button @click="client.security"><ShieldCheck />Безопасность</button
      ><button v-if="encrypted" @click="model.lock">
        <LockKeyhole />Заблокировать
      </button>
    </footer>
  </main>
</template>

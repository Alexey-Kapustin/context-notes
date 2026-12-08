<script setup lang="ts">
import { ref, watch } from 'vue'
import {
  groupName,
  validGroup,
  MAX_GROUP_LENGTH,
  type ContextSelection,
  type ContextType,
  type UrlRules,
} from '../../entities/context'
const props = defineProps<{
  selection: ContextSelection
  forcedGlobal: boolean
}>()
const emit = defineEmits<{ change: [ContextSelection] }>()
const editing = ref(false)
const draft = ref('')
const rules: { key: keyof UrlRules; label: string }[] = [
  { key: 'stripTracking', label: 'Удалять рекламные метки' },
  { key: 'includeQuery', label: 'Учитывать query-параметры' },
  { key: 'includeHash', label: 'Учитывать фрагмент (#hash)' },
  { key: 'includeProtocol', label: 'Различать HTTP и HTTPS' },
  { key: 'trimTrailingSlash', label: 'Убирать завершающий слеш' },
]
watch(
  () => [props.selection, props.forcedGlobal],
  () => {
    editing.value = false
  },
)
function editGroup() {
  draft.value = props.selection.group
  editing.value = true
}
function choose(type: ContextType) {
  if (type === 'custom' && !props.selection.group) {
    editGroup()
    return
  }
  editing.value = false
  emit('change', { ...props.selection, type })
}
function applyGroup() {
  const group = groupName(draft.value)
  if (validGroup(group)) {
    emit('change', { ...props.selection, type: 'custom', group })
    editing.value = false
  }
}
</script>
<template>
  <div class="contexts">
    <label
      >Контекст
      <select
        :value="forcedGlobal ? 'global' : editing ? 'custom' : selection.type"
        :disabled="forcedGlobal"
        @change="
          choose(($event.target as HTMLSelectElement).value as ContextType)
        "
      >
        <option value="page">Страница</option>
        <option value="domain">Домен</option>
        <option value="global">Все сайты</option>
        <option value="custom">Группа</option>
      </select>
    </label>
    <form v-if="editing" @submit.prevent="applyGroup">
      <label
        >Название группы<input
          v-model="draft"
          required
          :maxlength="MAX_GROUP_LENGTH"
      /></label>
      <button type="submit" :disabled="!validGroup(groupName(draft))">
        Выбрать
      </button>
      <button type="button" @click="editing = false">Отмена</button>
    </form>
    <button
      v-else-if="!forcedGlobal && selection.type === 'custom'"
      @click="editGroup"
    >
      Сменить группу
    </button>
    <details v-if="!forcedGlobal && selection.type === 'page' && !editing">
      <summary>Правила адреса страницы</summary>
      <label v-for="item in rules" :key="item.key"
        ><input
          type="checkbox"
          :checked="selection.rules[item.key]"
          @change="
            emit('change', {
              ...selection,
              rules: {
                ...selection.rules,
                [item.key]: ($event.target as HTMLInputElement).checked,
              },
            })
          "
        />{{ item.label }}</label
      >
    </details>
  </div>
</template>

<script setup lang="ts">
import { Button } from '@shared/ui/button'
import { Checkbox } from '@shared/ui/checkbox'
import { Field } from '@shared/ui/field'
import { Input } from '@shared/ui/input'
import ContextTypeSelect from '@features/switch-context/ContextTypeSelect.vue'
import { computed, ref, watch } from 'vue'
import {
  groupName,
  validGroup,
  MAX_GROUP_LENGTH,
  type ContextSelection,
  type ContextType,
  type UrlRules,
} from '@entities/context'
const props = defineProps<{
  selection: ContextSelection
  forcedGlobal: boolean
}>()
const emit = defineEmits<{ change: [ContextSelection] }>()
const editing = ref(false)
const draft = ref('')
const displayedType = computed<ContextType>(() => {
  if (props.forcedGlobal) return 'global'
  if (editing.value) return 'custom'
  return props.selection.type
})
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
function changeRule(key: keyof UrlRules, checked: boolean) {
  emit('change', {
    ...props.selection,
    rules: { ...props.selection.rules, [key]: checked },
  })
}
</script>
<template>
  <div class="contexts">
    <Field label="Контекст">
      <ContextTypeSelect
        :model-value="displayedType"
        :disabled="forcedGlobal"
        @update:model-value="choose"
      />
    </Field>
    <form v-if="editing" @submit.prevent="applyGroup">
      <Field label="Название группы">
        <Input v-model="draft" required :maxlength="MAX_GROUP_LENGTH" />
      </Field>
      <Button type="submit" :disabled="!validGroup(groupName(draft))">
        Выбрать
      </Button>
      <Button @click="editing = false">Отмена</Button>
    </form>
    <Button
      v-else-if="!forcedGlobal && selection.type === 'custom'"
      @click="editGroup"
    >
      Сменить группу
    </Button>
    <details v-if="!forcedGlobal && selection.type === 'page' && !editing">
      <summary>Правила адреса страницы</summary>
      <label v-for="item in rules" :key="item.key">
        <Checkbox
          :model-value="selection.rules[item.key]"
          @update:model-value="changeRule(item.key, $event)"
        />
        {{ item.label }}
      </label>
    </details>
  </div>
</template>

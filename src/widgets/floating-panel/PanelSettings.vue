<script setup lang="ts">
import ContextSwitcher from '@features/switch-context/ContextSwitcher.vue'
import type {
  ContextSelection,
  ContextType,
  ResolvedContext,
} from '@entities/context'
import type { Mode } from '@entities/panel'
import { Field } from '@shared/ui/field'
import { Select } from '@shared/ui/select'

defineProps<{
  context: ResolvedContext
  selection: ContextSelection
  mode: Mode
}>()
const emit = defineEmits<{
  select: [Mode]
  contextChange: [ContextSelection]
}>()
const encrypted = defineModel<boolean>('encrypted', { required: true })

const CONTEXT_LABELS: Record<ContextType, string> = {
  page: 'Текущая страница',
  domain: 'Домен',
  global: 'Глобальный контекст',
  custom: 'Группа',
}
const MODE_LABELS: Record<Mode, string> = {
  context: 'По странице',
  pinned: 'Закреплённый',
  global: 'Глобальный',
}
</script>

<template>
  <section class="panel-settings">
    <small>{{ CONTEXT_LABELS[context.type] }}</small>
    <h2 v-if="context.type === 'custom'">{{ context.label }}</h2>
    <Field label="Заметки">
      <Select v-model="encrypted">
        <option :value="false">Открытые</option>
        <option :value="true">Зашифрованные</option>
      </Select>
    </Field>
    <ContextSwitcher
      :selection="selection"
      :forced-global="mode === 'global'"
      @change="emit('contextChange', $event)"
    />
    <Field label="Режим панели">
      <Select :model-value="mode" @update:model-value="emit('select', $event)">
        <option
          v-for="(label, value) in MODE_LABELS"
          :key="value"
          :value="value"
        >
          {{ label }}
        </option>
      </Select>
    </Field>
  </section>
</template>

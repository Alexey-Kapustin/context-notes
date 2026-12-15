<script setup lang="ts" generic="Value extends string | number">
defineOptions({ name: 'UiInput' })

defineProps<{ type?: 'text' | 'search' | 'number' | 'url' }>()
const model = defineModel<Value>({ required: true })
</script>

<template>
  <input v-model="model" :type="type ?? 'text'" />
</template>

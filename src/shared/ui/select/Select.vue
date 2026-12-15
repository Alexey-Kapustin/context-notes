<script setup lang="ts" generic="Value extends string | number | boolean">
defineOptions({ name: 'UiSelect' })

const model = defineModel<Value>({ required: true })
</script>

<template>
  <select v-model="model">
    <slot />
  </select>
</template>

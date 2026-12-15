<script setup lang="ts">
defineOptions({ name: 'UiCheckbox' })

const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <input v-model="checked" type="checkbox" />
</template>

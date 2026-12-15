<script setup lang="ts">
defineOptions({ name: 'UiField' })

defineProps<{ label: string }>()
</script>

<template>
  <label>
    {{ label }}
    <slot />
  </label>
</template>

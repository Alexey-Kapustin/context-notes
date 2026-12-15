<script setup lang="ts">
import type { ButtonHTMLAttributes } from 'vue'

defineOptions({ name: 'UiButton' })

withDefaults(
  defineProps<{
    type?: ButtonHTMLAttributes['type']
    variant?: 'default' | 'primary' | 'ghost'
  }>(),
  { type: 'button', variant: 'default' },
)
</script>

<template>
  <button :type="type" :data-variant="variant">
    <slot />
  </button>
</template>

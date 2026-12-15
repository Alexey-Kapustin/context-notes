<script setup lang="ts">
defineOptions({ name: 'UiBox' })

withDefaults(
  defineProps<{
    as?: 'div' | 'section'
    compact?: boolean
  }>(),
  { as: 'div' },
)
</script>

<template>
  <component
    :is="as"
    class="rounded-xl border border-secondary p-5"
    :class="compact ? 'space-y-3' : 'space-y-4'"
  >
    <slot />
  </component>
</template>

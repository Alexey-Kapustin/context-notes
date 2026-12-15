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
  <component :is="as" class="box" :class="{ compact }">
    <slot />
  </component>
</template>

<style scoped>
.box {
  --box-spacing: 1rem;
  padding: 1.25rem;
  border: 1px solid var(--color-secondary);
  border-radius: 0.75rem;
}

.compact {
  --box-spacing: 0.75rem;
}

:where(.box > :slotted(:not(:last-child))) {
  margin-block-end: var(--box-spacing);
}
</style>

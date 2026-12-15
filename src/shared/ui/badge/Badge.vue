<script setup lang="ts">
import { Primitive, type PrimitiveProps } from 'reka-ui'

defineOptions({ name: 'UiBadge' })

withDefaults(
  defineProps<
    PrimitiveProps & {
      variant?: 'default' | 'secondary' | 'destructive' | 'outline'
    }
  >(),
  { variant: 'default' },
)
</script>

<template>
  <Primitive
    :as="as"
    :as-child="asChild"
    data-slot="badge"
    :data-variant="variant"
    class="badge"
  >
    <slot />
  </Primitive>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: fit-content;
  flex-shrink: 0;
  gap: 0.25rem;
  overflow: hidden;
  padding: 0.125rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 9999px;
  font-size: 0.75rem;
  line-height: 1rem;
  font-weight: 500;
  white-space: nowrap;
  transition:
    color 0.15s,
    box-shadow 0.15s;
}

.badge[data-variant='secondary'] {
  background: var(--color-secondary);
  color: var(--color-secondary-foreground);
}

.badge[data-variant='destructive'] {
  color: white;
}

.badge[data-variant='outline'] {
  border-color: currentColor;
  color: var(--color-foreground);
}

.badge:focus-visible {
  box-shadow: 0 0 0 3px currentColor;
}

:slotted(svg) {
  width: 0.75rem;
  height: 0.75rem;
  pointer-events: none;
}

@media (hover: hover) {
  a.badge[data-variant='secondary']:hover {
    background: color-mix(in oklab, var(--color-secondary) 90%, transparent);
  }
}
</style>

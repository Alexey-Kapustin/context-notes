<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import type { Palette } from '@entities/settings'
import type { ResolvedContext } from '@entities/context'
import {
  attachWorkspace,
  workspaceAddress,
} from '@infrastructure/messaging/workspace-frame'
const props = defineProps<{
  encrypted: boolean
  context: ResolvedContext
  palette: Palette
  activation: number
}>()
const address = workspaceAddress(props.encrypted)
const frame = ref<HTMLIFrameElement>()
let bridge: ReturnType<typeof attachWorkspace> | undefined
function attach() {
  bridge?.close()
  if (frame.value)
    bridge = attachWorkspace(
      frame.value,
      address.token,
      () => props.context,
      () => props.palette,
      props.encrypted,
    )
}
watch(
  () => props.context.id,
  () => bridge?.refresh(),
)
watch(
  () => props.activation,
  () => bridge?.activate(),
)
watch(
  () => props.palette,
  () => bridge?.refreshPalette(),
)
onBeforeUnmount(() => bridge?.close())
</script>
<template>
  <iframe
    ref="frame"
    title="Рабочая область заметок"
    allow="clipboard-write"
    :src="address.url"
    @load="attach"
  />
</template>

<script setup lang="ts">
import type { ContextType } from '@entities/context'
import { Select } from '@shared/ui/select'

const type = defineModel<ContextType>({ required: true })
</script>

<template>
  <Select v-model="type">
    <option value="page">Страница</option>
    <option value="domain">Домен</option>
    <option value="global">Все сайты</option>
    <option value="custom">Группа</option>
  </Select>
</template>

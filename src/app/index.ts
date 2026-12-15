import { createApp } from 'vue'
import { DashboardPage } from '@pages/dashboard'
import '@app/styles'

export function mountPopup(element: string): void {
  createApp(DashboardPage).mount(element)
}

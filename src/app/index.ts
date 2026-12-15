import { createApp } from 'vue'
import { DashboardPage } from '@pages/dashboard'
import '@app/styles/index.css'

export function mountPopup(element: string): void {
  createApp(DashboardPage).mount(element)
}

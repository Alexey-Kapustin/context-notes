import { createApp } from 'vue'
import { DashboardPage } from '@/pages/dashboard'
import './styles/index.css'

export function mountPopup(element: string): void {
  createApp(DashboardPage).mount(element)
}

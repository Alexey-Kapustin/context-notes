export const palettes = {
  green: { label: 'Зелёный', hue: 145 },
  teal: { label: 'Бирюзовый', hue: 178 },
  blue: { label: 'Синий', hue: 215 },
  violet: { label: 'Фиолетовый', hue: 267 },
  pink: { label: 'Розовый', hue: 325 },
  red: { label: 'Красный', hue: 355 },
  orange: { label: 'Оранжевый', hue: 26 },
  amber: { label: 'Янтарный', hue: 46 },
} as const
export type Palette = keyof typeof palettes
export const defaultPalette: Palette = 'blue'

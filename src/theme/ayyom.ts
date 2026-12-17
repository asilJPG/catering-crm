import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

/**
 * Тема AYYOM в светлом нейтральном стиле (референс SnowUI): белые поверхности, светло-серые
 * подложки, графитовый акцент, тонкие границы. Шрифт Inter (с кириллицей, подключён в index.css).
 * Семантические цвета статусов берём из нейтральной темы: серый / синий / жёлтый / зелёный / красный.
 * Пары [светлая, тёмная]; интерфейс работает в светлой.
 */
const INK = '#1C1D22';

export const ayyomTheme = defineTheme({
  name: 'ayyom',
  extends: neutralTheme,
  typography: {
    scale: {base: 14, ratio: 1.2},
    body: {family: 'Inter', fallbacks: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'},
    heading: {
      family: 'Inter',
      fallbacks: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    },
  },
  tokens: {
    '--color-background-body': ['#FFFFFF', '#141518'],
    '--color-background-surface': ['#FFFFFF', '#1C1D22'],
    '--color-background-card': ['#FFFFFF', '#1C1D22'],
    '--color-background-muted': ['#F4F5F7', '#26272E'],
    '--color-background-popover': ['#FFFFFF', '#23242A'],
    '--color-background-inverted': [INK, '#F2F3F5'],

    '--color-text-primary': [INK, '#F2F3F5'],
    '--color-text-secondary': ['#8A8F98', '#A2A7B0'],
    '--color-icon-primary': [INK, '#F2F3F5'],
    '--color-icon-secondary': ['#8A8F98', '#A2A7B0'],

    '--color-border': ['#ECEDF1', '#30323A'],
    '--color-border-emphasized': ['#D9DBE1', '#474954'],

    // Акцент — графитовый: первичные кнопки, фокус, выделение. Статусы остаются семантическими.
    '--color-accent': [INK, '#F2F3F5'],
    '--color-on-accent': ['#FFFFFF', '#1C1D22'],
    '--color-accent-muted': ['#EDEEF1', '#2A2B32'],
    '--color-text-accent': [INK, '#F2F3F5'],
    '--color-icon-accent': [INK, '#F2F3F5'],
  },
});

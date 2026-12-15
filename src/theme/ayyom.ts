import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

/**
 * Фирменная тема AYYOM — по лендингу cateringlanding: бордово-чёрный, золото и крем,
 * заголовки Playfair Display, интерфейс Jost (оба с кириллицей, подключены в index.css).
 * Пары [светлая, тёмная]: в светлой работает основная область, в тёмной — боковое меню.
 */
const BURGUNDY_BLACK = '#14050A';
const BURGUNDY = '#2A0D17';
const GOLD = '#C9A46A';
const CREAM = '#FBF6EC';

export const ayyomTheme = defineTheme({
  name: 'ayyom',
  extends: neutralTheme,
  typography: {
    scale: {base: 14, ratio: 1.2},
    body: {family: 'Jost', fallbacks: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'},
    heading: {family: 'Playfair Display', fallbacks: 'Georgia, "Times New Roman", serif'},
  },
  tokens: {
    '--color-background-body': [CREAM, BURGUNDY_BLACK],
    '--color-background-surface': ['#FFFFFF', '#1D0810'],
    '--color-background-card': ['#FFFFFF', '#1D0810'],
    '--color-background-muted': ['#F4ECDD', BURGUNDY],
    '--color-background-popover': ['#FFFFFF', '#241019'],
    '--color-background-inverted': [BURGUNDY, GOLD],

    '--color-text-primary': [BURGUNDY, '#F3E7D3'],
    '--color-text-secondary': ['#7B625A', '#BFA98E'],
    '--color-icon-primary': [BURGUNDY, '#F3E7D3'],
    '--color-icon-secondary': ['#7B625A', '#BFA98E'],

    '--color-border': ['#E8DCC6', '#3B1C27'],
    '--color-border-emphasized': ['#D3BE98', '#5C3542'],

    // Золото — для действий и выделения. На кремовом фоне текст делаем темнее ради контраста.
    '--color-accent': [GOLD, GOLD],
    '--color-on-accent': [BURGUNDY_BLACK, BURGUNDY_BLACK],
    '--color-accent-muted': ['#F3E6CC', '#3A2617'],
    '--color-text-accent': ['#8A6A2F', '#DDBD84'],
    '--color-icon-accent': ['#8A6A2F', '#DDBD84'],
  },
});

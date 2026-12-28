// Шрифты вшиты в game.js: в изолированной рамке площадки отдельные файлы шрифтов браузер может не отдать.
import delaL from './fonts/dela-latin.woff2'; import delaC from './fonts/dela-cyrillic.woff2';
import aL5 from './fonts/alegreya-latin-500.woff2'; import aC5 from './fonts/alegreya-cyrillic-500.woff2'; import aL8 from './fonts/alegreya-latin-800.woff2'; import aC8 from './fonts/alegreya-cyrillic-800.woff2';
const L = 'U+0000-00FF, U+02BB-02BC, U+2000-206F', C = 'U+0400-045F, U+0490-0491, U+2116';
for (const [family, data, unicodeRange, weight] of [['Dela', delaL, L, '400'], ['Dela', delaC, C, '400'], ['Alegreya', aL5, L, '500'], ['Alegreya', aC5, C, '500'], ['Alegreya', aL8, L, '800'], ['Alegreya', aC8, C, '800']] as const) document.fonts.add(new FontFace(family, data, { unicodeRange, weight }));

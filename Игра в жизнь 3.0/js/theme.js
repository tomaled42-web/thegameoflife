/* Цветовая тема хранится отдельно от игрового прогресса. */
'use strict';

const THEME_KEY = 'lifegame.theme';
const THEMES = [
  { id: 'violet', label: 'Фиолетовая', background: '#08080a' },
  { id: 'forest', label: 'Зелёная', background: '#071611' },
  { id: 'amber', label: 'Янтарная', background: '#16110c' },
];

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme.id;
  document.querySelector('meta[name="theme-color"]').content = theme.background;
}

// Применяем сохранённый цвет в <head>, до первого отображения страницы.
let savedTheme;
try { savedTheme = localStorage.getItem(THEME_KEY); } catch (e) { }
applyTheme(THEMES.find(theme => theme.id === savedTheme) || THEMES[0]);

function themePicker(place) {
  const active = document.documentElement.dataset.theme;
  return `<fieldset class="theme-picker">
    <legend>Тема оформления</legend>
    <div class="theme-options">
      ${THEMES.map(({ id, label }) => `<label class="theme-option">
        <input type="radio" name="theme-${place}" data-change="chooseTheme" value="${id}" ${id === active ? 'checked' : ''}>
        <span class="theme-option-content">
          <span class="theme-sample" data-theme="${id}" aria-hidden="true"><i></i></span>
          <span class="theme-name">${label}</span>
        </span>
      </label>`).join('')}
    </div>
  </fieldset>`;
}

function chooseTheme(input) {
  const theme = THEMES.find(theme => theme.id === input.value);
  if (!theme) return false;
  applyTheme(theme);
  try { localStorage.setItem(THEME_KEY, theme.id); } catch (e) { }
  document.querySelectorAll('input[data-change="chooseTheme"]').forEach(radio => {
    radio.checked = radio.value === theme.id;
  });
  return false;
}

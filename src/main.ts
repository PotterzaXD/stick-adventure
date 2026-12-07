import './style.css';
import { h } from './dom';
import { Game } from './game';
import { lang, setLang, t } from './i18n';
import { iconCanvas, stickman } from './paper';
import { sfx } from './sfx';

const app = document.getElementById('app')!;
let game: Game | null = null;
document.documentElement.lang = lang;

function start(load: boolean) {
  sfx.unlock();
  app.replaceChildren();
  game = new Game(() => {
    game?.destroy();
    game = null;
    title();
  }, load ? Game.readSave() : null);
  app.append(game.el);
}

function title() {
  const saved = Game.readSave();
  const dave = iconCanvas(140, 190, (c) => {
    c.translate(0, 88);
    stickman(c, 0, 0, 0.78, { flip: -1, color: '#212121', t: 0, pose: 'shout', shirt: '#ff7043', cap: '#1e88e5', angry: true });
  });
  const newGame = () => {
    if (saved && !confirm(t('newGameQ'))) return;
    Game.clearSave();
    start(false);
  };
  app.replaceChildren(
    h(
      'div',
      { class: 'title' },
      h('div', { class: 'title-card' }, h('h1', {}, t('title')), h('p', { class: 'by' }, t('by'))),
      h('div', { class: 'title-dave' }, dave),
      h(
        'div',
        { class: 'title-buttons' },
        saved ? h('button', { class: 'btn primary big', onclick: () => start(true) }, `▶ ${t('continue')}`) : null,
        h('button', { class: `btn ${saved ? 'ghost' : 'primary'} big`, onclick: newGame }, `✦ ${t('newGame')}`),
        h(
          'button',
          {
            class: 'btn ghost',
            onclick: () => {
              setLang(lang === 'en' ? 'th' : 'en');
              title();
            },
          },
          `🌐 ${t('language')}`,
        ),
      ),
      h('p', { class: 'controls' }, t('controls')),
    ),
  );
}

title();

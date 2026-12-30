import { device, DOWNLOADS } from './device.js';

const LATEST = 'https://github.com/chouket-be/kibo/releases/latest/download/';

// French is written in the page; this is what changes in English, plus the texts the page builds itself.
const EN = {
  page: 'Kibo: a study plan you can keep',
  title: 'A study plan you can keep.',
  lead: 'Kibo organises your courses and revision all year long, and adapts to you.',
  open: 'Open Kibo',
  browser: 'or open it in the browser',
  facts: 'Free, open source, no account.',
  weekAlt: 'The page of the day in Kibo: the next session and the ones after',
  planTitle: 'Demanding, but doable',
  planText: 'Kibo starts from your timetable, your commute and your days off. Missed a session? It finds it a new place.',
  planAlt: 'The schedule: missed sessions are placed again on the following days',
  placeTitle: 'A calm place, made for studying',
  placeText: 'Courses, notes, cards, quizzes and mock exams. Nothing else around.',
  placeAlt: 'An open chapter, with its cards and its quiz',
  helpTitle: 'With your assistant, Kibo follows you more closely',
  helpText: 'Claude, ChatGPT, Gemini… The one you already use.',
  withIt: 'With',
  advised: 'Strongly recommended',
  withText: 'It sorts your courses, writes material made for you and adapts Kibo much faster.',
  without: 'Without',
  withoutText: 'You sort and add all your courses yourself. Kibo still plans.',
  helpAlt: 'A tidy course: its exam, its programme and its chapters',
  endTitle: 'Free, and yours',
  endText: 'The code is open, under the Apache 2.0 licence. Your courses and progress stay on your device.',
  by: 'Kibo, by',
  footLabel: 'Footer',
  licence: 'Licence (in French)',
  news: 'What is new (in French)',
  privacy: 'Privacy (in French)',
  helpDialog: 'Kibo is downloading',
  stuck: 'Stuck?',
  stuckLink: 'Open Kibo in the browser',
  stuckEnd: ', with nothing to install.',
  got: 'Got it',
};

const BUTTONS = {
  fr: { win: 'Télécharger pour Windows', mac: 'Télécharger pour Mac', linux: 'Télécharger pour Linux' },
  en: { win: 'Download for Windows', mac: 'Download for Mac', linux: 'Download for Linux' },
};

/** First launch, without a terminal: a sentence, then what to do if the computer objects. */
const HELP = {
  fr: {
    win: ['Ouvre le fichier téléchargé.', 'Si Windows affiche un écran bleu, choisis <strong>Informations complémentaires</strong>.', 'Puis <strong>Exécuter quand même</strong>.'],
    mac: ['Ouvre le fichier, puis glisse Kibo dans Applications.', 'Lance Kibo. Si ton Mac le bloque, ferme le message.', 'Va dans <strong>Réglages Système</strong>, puis <strong>Confidentialité et sécurité</strong>.', 'Tout en bas, clique sur <strong>Ouvrir quand même</strong>.'],
    linux: ['Autorise le fichier à s’ouvrir.', 'Clic droit sur le fichier, puis <strong>Propriétés</strong>.', 'Active <strong>Exécutable comme programme</strong>.', 'Double-clique pour lancer Kibo.'],
  },
  en: {
    win: ['Open the downloaded file.', 'If Windows shows a blue screen, choose <strong>More info</strong>.', 'Then <strong>Run anyway</strong>.'],
    mac: ['Open the file, then drag Kibo into Applications.', 'Start Kibo. If your Mac blocks it, close the message.', 'Go to <strong>System Settings</strong>, then <strong>Privacy &amp; Security</strong>.', 'At the bottom, click <strong>Open Anyway</strong>.'],
    linux: ['Allow the file to run.', 'Right-click the file, then <strong>Properties</strong>.', 'Turn on <strong>Executable as program</strong>.', 'Double-click to start Kibo.'],
  },
};

const all = (selector) => document.querySelectorAll(selector);
const FR = { page: document.title };
all('[data-i18n]').forEach((el) => (FR[el.dataset.i18n] = el.textContent));
all('[data-i18n-alt]').forEach((el) => (FR[el.dataset.i18nAlt] = el.alt));
all('[data-i18n-label]').forEach((el) => (FR[el.dataset.i18nLabel] = el.getAttribute('aria-label')));

const computer = device(navigator.userAgent, navigator.maxTouchPoints);
const help = document.getElementById('help');
let lang = 'fr';

function show(next) {
  lang = next;
  const text = lang === 'en' ? EN : FR;
  document.documentElement.lang = lang;
  document.title = text.page;
  all('[data-i18n]').forEach((el) => (el.textContent = text[el.dataset.i18n]));
  all('[data-i18n-alt]').forEach((el) => (el.alt = text[el.dataset.i18nAlt]));
  all('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', text[el.dataset.i18nLabel]));
  all('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  if (computer !== 'web') all('[data-get]').forEach((a) => (a.textContent = BUTTONS[lang][computer]));
}

if (computer !== 'web') {
  all('[data-web]').forEach((a) => (a.hidden = false));
  all('[data-get]').forEach((a) => {
    a.href = LATEST + DOWNLOADS[computer];
    // The download starts by itself; the help opens beside it.
    a.addEventListener('click', () => {
      const [first, ...steps] = HELP[lang][computer];
      document.getElementById('help-first').textContent = first;
      document.getElementById('help-steps').innerHTML = steps.map((step) => `<li>${step}</li>`).join('');
      help.showModal();
    });
  });
}
document.getElementById('help-close').addEventListener('click', () => help.close());

function saved() {
  try {
    return localStorage.getItem('kibo-lang');
  } catch {
    return null;
  }
}
all('[data-lang]').forEach((button) =>
  button.addEventListener('click', () => {
    try {
      localStorage.setItem('kibo-lang', button.dataset.lang);
    } catch {
      // Storage blocked: the choice lasts until the page closes.
    }
    show(button.dataset.lang);
  }),
);
document.getElementById('lang').hidden = false;
const asked = new URLSearchParams(location.search).get('lang');
show([asked, saved()].find((l) => l === 'fr' || l === 'en') ?? (navigator.language.startsWith('fr') ? 'fr' : 'en'));

import { device, DOWNLOADS } from './device.js';
import { EN } from './en.js';

const BUTTONS = {
  fr: { win: 'Télécharger Tiwi pour Windows', mac: 'Télécharger Tiwi pour Mac', linux: 'Télécharger Tiwi pour Linux' },
  en: { win: 'Download Tiwi for Windows', mac: 'Download Tiwi for Mac', linux: 'Download Tiwi for Linux' },
};

/** First launch, without a terminal: a sentence, then what to do if the computer objects. */
const HELP = {
  fr: {
    win: ['Ouvre le fichier téléchargé.', 'Si Windows affiche un écran bleu, choisis <strong>Informations complémentaires</strong>.', 'Puis <strong>Exécuter quand même</strong>.'],
    mac: ['Ouvre le fichier, puis glisse Tiwi dans Applications.', 'Lance Tiwi. Si ton Mac le bloque, ferme le message.', 'Va dans <strong>Réglages Système</strong>, puis <strong>Confidentialité et sécurité</strong>.', 'Tout en bas, clique sur <strong>Ouvrir quand même</strong>.'],
    linux: ['Autorise le fichier à s’ouvrir.', 'Clic droit sur le fichier, puis <strong>Propriétés</strong>.', 'Active <strong>Exécutable comme programme</strong>.', 'Double-clique pour lancer Tiwi.'],
  },
  en: {
    win: ['Open the downloaded file.', 'If Windows shows a blue screen, choose <strong>More info</strong>.', 'Then <strong>Run anyway</strong>.'],
    mac: ['Open the file, then drag Tiwi into Applications.', 'Start Tiwi. If your Mac blocks it, close the message.', 'Go to <strong>System Settings</strong>, then <strong>Privacy &amp; Security</strong>.', 'At the bottom, click <strong>Open Anyway</strong>.'],
    linux: ['Allow the file to run.', 'Right-click the file, then <strong>Properties</strong>.', 'Turn on <strong>Executable as program</strong>.', 'Double-click to start Tiwi.'],
  },
};

const all = (selector) => document.querySelectorAll(selector);
// Each language has its own address: / in French, /en/ in English.
const lang = document.documentElement.lang === 'en' ? 'en' : 'fr';
const HOME = { fr: '/', en: '/en/' };

const computer = device(navigator.userAgent, navigator.maxTouchPoints);
const help = document.getElementById('help');

if (computer !== 'web') {
  all('[data-web]').forEach((a) => (a.hidden = false));
  all('[data-get]').forEach((a) => {
    a.textContent = BUTTONS[lang][computer];
    a.href = DOWNLOADS[computer];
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
    return localStorage.getItem('tiwi-lang') ?? localStorage.getItem('kibo-lang');
  } catch {
    return null;
  }
}
function remember(choice) {
  try {
    localStorage.setItem('tiwi-lang', choice);
  } catch {
    // Storage blocked: the address alone keeps the choice.
  }
}
all('[data-lang]').forEach((button) => {
  button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  button.addEventListener('click', () => {
    remember(button.dataset.lang);
    location.assign(HOME[button.dataset.lang]);
  });
});
document.getElementById('lang').hidden = false;

// Old links carry ?lang=; a student who chose English keeps it. Nothing is guessed from the browser:
// search engines read the French page with an English one.
const asked = new URLSearchParams(location.search).get('lang');
if (asked === 'en' || asked === 'fr') remember(asked);
const wanted = asked === 'en' || asked === 'fr' ? asked : lang === 'fr' && saved() === 'en' ? 'en' : lang;
if (wanted !== lang) location.replace(HOME[wanted]);

/** The address of this page, and nothing about the student. */
all('[data-share]').forEach((button) => {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const url = `https://tiwi.chouket.be${HOME[lang]}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'Tiwi', url });
      await navigator.clipboard.writeText(url);
      button.textContent = lang === 'en' ? EN.copied : 'Lien copié';
    } catch {
      // Sharing closed by the student, or refused: nothing to say.
    }
  });
});

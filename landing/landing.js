// Language and theme of the public page. The English text of index.html reads without this file.
const I18N = {
  en: {
    pageTitle: 'Kibo — One calm desk for your whole semester',
    themeAria: 'Theme',
    themeAuto: 'Auto',
    themeLight: 'Light',
    themeDark: 'Dark',
    langAria: 'Language',
    heroTitle: 'One calm desk for your whole semester.',
    heroLead: 'Your schedule, your courses and your revision in one place. Everything stays on your device.',
    download: 'Download the desktop app',
    guide: 'Local guide',
    facts: 'Open-core · Apache-2.0 · Local-first',
    navToday: 'Today',
    navSchedule: 'Schedule',
    navReview: 'Needs review',
    navErrors: 'Error notebook',
    navImport: 'Import / Agents',
    openChapter: 'Open chapter',
    openSchedule: 'Open schedule',
    reviewCards: 'Review cards · 6 due',
    courses: 'Courses',
    sampleCourse: 'Sample Course',
    daysLeft: '17d left',
    shotCaption: 'The home of the app, with its sample course.',
    planTitle: 'A schedule that follows your results',
    planLead: 'Three weeks before the exams or at the start of the year: the guided setup adapts. Weak chapters come back sooner.',
    planMore: 'Drop your <code>.ics</code> calendar to count the trips between campuses, and capture your course files from Moodle or another LMS.',
    dayAria: 'Sample day',
    slotBreakfast: 'Breakfast & plan review',
    slotLunch: 'Lunch break',
    slotPause: 'Afternoon recharge',
    studyTitle: 'Revise until it holds',
    studyLead: 'SM-2 flashcards, quizzes, exercises, mock exams and an error notebook.',
    studyMore: 'Before each exam, export a single synthesis pack.',
    figureAlt: 'Binary search on a sorted array: the first half is ruled out, the middle of the rest is highlighted.',
    figureLegend: 'Binary search, a chapter of the sample course.',
    agentsTitle: 'With agents, or without',
    agentsLead: 'Step-by-step guides for Claude Code, Codex, Antigravity, Cursor or a web chat.',
    agentsMore: 'Or do everything yourself, starting with the <code>.ics</code> import. Your progress never leaves your device.',
    installTitle: 'Install your way',
    desktopTitle: 'Desktop app',
    desktopText: 'macOS (<code>arm64</code>, <code>x64</code>), Windows (<code>.exe</code>) and Linux (<code>.AppImage</code>), with SHA-256 checksums.',
    latest: 'Latest release',
    webTitle: 'Installable web app',
    webText: 'Host the static build free on Cloudflare Pages or GitHub Pages, then click <strong>Install app</strong> in Chrome, Edge or Safari. It works offline, with no system warning.',
    setupGuide: 'Setup guide',
    unsignedTitle: 'First launch of the unsigned desktop builds',
    unsignedList: '<li><strong>macOS:</strong> drag <code>Kibo.app</code> to Applications, then run <code>xattr -cr "/Applications/Kibo.app"</code> (or System Settings → Privacy &amp; Security → Open Anyway).</li><li><strong>Windows:</strong> if SmartScreen appears, click <strong>More info → Run anyway</strong>.</li><li><strong>Linux:</strong> run <code>chmod +x Kibo*.AppImage</code> before launching.</li>',
    footer: 'Kibo by Chouket · Apache-2.0 open-core · Optional managed Chouket Cloud add-ons planned separately',
    releases: 'Releases',
  },
  fr: {
    pageTitle: 'Kibo — Un bureau serein pour tout votre semestre',
    themeAria: 'Thème',
    themeAuto: 'Auto',
    themeLight: 'Clair',
    themeDark: 'Nuit',
    langAria: 'Langue',
    heroTitle: 'Un bureau serein pour tout votre semestre.',
    heroLead: 'Votre planning, vos cours et vos révisions au même endroit. Tout reste sur votre appareil.',
    download: 'Télécharger l’application',
    guide: 'Guide local',
    facts: 'Open-core · Apache-2.0 · Local-first',
    navToday: 'Aujourd’hui',
    navSchedule: 'Planning',
    navReview: 'À revoir',
    navErrors: 'Carnet d’erreurs',
    navImport: 'Importer / Agents',
    openChapter: 'Ouvrir le chapitre',
    openSchedule: 'Ouvrir le planning',
    reviewCards: 'Réviser les cartes · 6 à revoir',
    courses: 'Cours',
    sampleCourse: 'Sample Course',
    daysLeft: 'J-17',
    shotCaption: 'L’accueil de l’application, avec son cours d’exemple.',
    planTitle: 'Un planning qui suit vos résultats',
    planLead: 'Trois semaines avant les examens ou dès la rentrée : la configuration guidée s’adapte. Les chapitres fragiles reviennent plus tôt.',
    planMore: 'Déposez votre calendrier <code>.ics</code> pour compter les trajets entre campus, et récupérez vos supports depuis Moodle ou un autre LMS.',
    dayAria: 'Journée d’exemple',
    slotBreakfast: 'Petit-déjeuner et revue du plan',
    slotLunch: 'Pause déjeuner',
    slotPause: 'Pause après-midi',
    studyTitle: 'Réviser jusqu’à ce que ça tienne',
    studyLead: 'Flashcards SM-2, quiz, exercices, examens blancs et carnet d’erreurs.',
    studyMore: 'Avant chaque examen, exportez un seul pack de synthèse.',
    figureAlt: 'Recherche dichotomique sur un tableau trié : le début est éliminé, le milieu du reste est mis en évidence.',
    figureLegend: 'La recherche dichotomique, un chapitre du cours d’exemple.',
    agentsTitle: 'Avec des agents, ou sans',
    agentsLead: 'Des guides pas à pas pour Claude Code, Codex, Antigravity, Cursor ou un chat web.',
    agentsMore: 'Ou faites tout vous-même, à commencer par l’import <code>.ics</code>. Votre progression ne quitte jamais votre appareil.',
    installTitle: 'Installez à votre façon',
    desktopTitle: 'Application de bureau',
    desktopText: 'macOS (<code>arm64</code>, <code>x64</code>), Windows (<code>.exe</code>) et Linux (<code>.AppImage</code>), avec sommes de contrôle SHA-256.',
    latest: 'Dernière version',
    webTitle: 'Application web installable',
    webText: 'Hébergez le build statique gratuitement sur Cloudflare Pages ou GitHub Pages, puis cliquez sur <strong>Installer l’application</strong> dans Chrome, Edge ou Safari. Elle fonctionne hors ligne, sans avertissement du système.',
    setupGuide: 'Guide d’installation',
    unsignedTitle: 'Premier lancement des versions de bureau non signées',
    unsignedList: '<li><strong>macOS :</strong> glissez <code>Kibo.app</code> dans Applications, puis lancez <code>xattr -cr "/Applications/Kibo.app"</code> (ou Réglages Système → Confidentialité et sécurité → Ouvrir quand même).</li><li><strong>Windows :</strong> si SmartScreen apparaît, cliquez sur <strong>Informations complémentaires → Exécuter quand même</strong>.</li><li><strong>Linux :</strong> lancez <code>chmod +x Kibo*.AppImage</code> avant de démarrer.</li>',
    footer: 'Kibo by Chouket · Open-core Apache-2.0 · Options Chouket Cloud gérées prévues séparément',
    releases: 'Versions',
  },
};

const root = document.documentElement;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable
  }
}

function press(attribute, value) {
  document.querySelectorAll(`[${attribute}]`).forEach((button) => {
    button.setAttribute('aria-pressed', String(button.getAttribute(attribute) === value));
  });
}

function applyLang(lang) {
  const dict = I18N[lang];
  root.lang = lang;
  document.title = dict.pageTitle;
  press('data-set-lang', lang);
  document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = dict[el.dataset.i18n]));
  document.querySelectorAll('[data-i18n-html]').forEach((el) => (el.innerHTML = dict[el.dataset.i18nHtml]));
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => el.setAttribute('aria-label', dict[el.dataset.i18nAriaLabel]));
  document.querySelectorAll('[data-i18n-alt]').forEach((el) => (el.alt = dict[el.dataset.i18nAlt]));
}

function applyTheme(theme) {
  if (theme === 'auto') delete root.dataset.cqTheme;
  else root.dataset.cqTheme = theme;
  press('data-set-theme', theme);
}

function initialLang() {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked === 'fr' || asked === 'en') return asked;
  const saved = read('kibo-lang');
  if (saved === 'fr' || saved === 'en') return saved;
  return navigator.language.startsWith('fr') ? 'fr' : 'en';
}

document.querySelectorAll('[data-set-lang]').forEach((button) => {
  button.addEventListener('click', () => {
    save('kibo-lang', button.dataset.setLang);
    applyLang(button.dataset.setLang);
  });
});
document.querySelectorAll('[data-set-theme]').forEach((button) => {
  button.addEventListener('click', () => {
    save('kibo-theme', button.dataset.setTheme);
    applyTheme(button.dataset.setTheme);
  });
});
document.querySelectorAll('.js-only').forEach((el) => (el.hidden = false));
applyTheme(root.dataset.cqTheme ?? 'auto');
applyLang(initialLang());

/** The application's language, given by the preload. */
const detectLang = () => (window.atelierInstaller?.lang === 'fr' ? 'fr' : 'en');

const I18N = {
  en: {
    pageTitle: 'Tiwi — Moodle / LMS Capture',
    title: 'Capture Course Materials',
    subtitle: 'Sign in yourself in an ephemeral window, select which PDFs/slides to download, and preprocess them locally for your assistant.',
    step1Title: '1. Sign in to your course platform',
    step1Hint: 'Tiwi <strong>never sees or stores your password</strong>. The login session lives only in memory and is cleared as soon as you close the window.',
    urlLabel: 'Moodle / LMS course URL',
    openLoginBtn: 'Open Login Window',
    step2Title: '2. Detect & pick files to download',
    scanBtn: 'Scan Current Page',
    scanningBtn: 'Scanning…',
    scanIdle: 'Sign in and navigate to a course page, then click <strong>Scan Current Page</strong>.',
    scanOpened: 'Login window opened. Sign in manually, navigate to a course page, then click "Scan Current Page".',
    scanClosed: 'The login window is closed. Open it again to scan a course page.',
    scanNone: 'Scanned "{title}" — no downloadable links found on this page.',
    scanFound: 'Found {n} file link(s) on "{title}".',
    saveCourseLabel: 'Save into course folder',
    toggleAllBtn: 'Toggle all',
    downloadBtn: 'Download & Preprocess Selected',
    downloadingBtn: 'Downloading & preprocessing…',
    doneTitle: 'Preprocessing complete',
    doneSummary: 'Downloaded {downloaded} file(s){failNote} and generated COURSE-INDEX.md + PREPARED-FOR-AI.md.',
    failNote: ' ({n} skipped/failed)',
    nextStepsTitle: 'What to do next',
    nextStepsList:
      '<li>Open the preprocessed folder below and attach <code>PREPARED-FOR-AI.md</code> (and any PDFs without extracted text) to ChatGPT, Claude, or Gemini.</li>' +
      '<li>Copy the <strong>Step 2: next chapter prompt</strong> from the <strong>Import / Assistant</strong> tab inside Tiwi.</li>' +
      '<li>Drop the reply (<code>.json</code>) into Tiwi to add the chapter!</li>',
    openPreBtn: 'Open Preprocessed Folder',
    closeBtn: 'Done',
    errUrl: 'Enter a valid http:// or https:// URL for your Moodle / LMS page.',
    errOpen: 'Tiwi couldn’t open that page. Check the address and your connection, then try again.',
    errBlocked: 'Use your course platform’s public address, not a local or private network address.',
    errScan: 'Tiwi couldn’t scan this page. Open a course page in the login window and try again.',
    errSelect: 'Select at least one file to download.',
    errDownload: 'Download failed.',
  },
  fr: {
    pageTitle: 'Tiwi — Capture Moodle / LMS',
    title: 'Capturer les supports de cours',
    subtitle: 'Connecte-toi dans une fenêtre temporaire, sélectionne les PDF/slides à télécharger et prépare-les localement pour ton assistant.',
    step1Title: '1. Se connecter à ta plateforme de cours',
    step1Hint: 'Tiwi <strong>ne voit ni ne stocke jamais ton mot de passe</strong>. La session vit uniquement en mémoire et est effacée dès que tu fermes la fenêtre.',
    urlLabel: 'URL du cours Moodle / LMS',
    openLoginBtn: 'Ouvrir la fenêtre de connexion',
    step2Title: '2. Détecter et choisir les fichiers à télécharger',
    scanBtn: 'Analyser la page actuelle',
    scanningBtn: 'Analyse en cours…',
    scanIdle: 'Connecte-toi et va sur la page d’un cours, puis clique sur <strong>Analyser la page actuelle</strong>.',
    scanOpened: 'Fenêtre de connexion ouverte. Connecte-toi manuellement, ouvre la page d’un cours, puis clique sur «\u00a0Analyser la page actuelle\u00a0».',
    scanClosed: 'La fenêtre de connexion est fermée. Rouvre-la pour analyser la page d’un cours.',
    scanNone: '«\u00a0{title}\u00a0» analysée — aucun lien téléchargeable trouvé sur cette page.',
    scanFound: '{n} lien(s) de fichier trouvé(s) sur «\u00a0{title}\u00a0».',
    saveCourseLabel: 'Enregistrer dans le dossier du cours',
    toggleAllBtn: 'Tout cocher / décocher',
    downloadBtn: 'Télécharger et préparer la sélection',
    downloadingBtn: 'Téléchargement et préparation…',
    doneTitle: 'Préparation terminée',
    doneSummary: '{downloaded} fichier(s) téléchargé(s){failNote}, COURSE-INDEX.md et PREPARED-FOR-AI.md générés.',
    failNote: ' ({n} ignoré(s)/en échec)',
    nextStepsTitle: 'Étapes suivantes',
    nextStepsList:
      '<li>Ouvre le dossier préparé ci-dessous et joins <code>PREPARED-FOR-AI.md</code> (et les PDF sans texte extrait) à ton assistant (Claude, ChatGPT ou Gemini).</li>' +
      '<li>Copie le prompt <strong>Étape 2\u00a0: chapitre suivant</strong> depuis l’onglet <strong>Importer / Assistant</strong> dans Tiwi.</li>' +
      '<li>Dépose la réponse (<code>.json</code>) dans Tiwi pour ajouter le chapitre\u00a0!</li>',
    openPreBtn: 'Ouvrir le dossier préparé',
    closeBtn: 'Terminé',
    errUrl: 'Saisis une URL http:// ou https:// valide pour ta page Moodle / LMS.',
    errOpen: 'Tiwi n’a pas pu ouvrir cette page. Vérifie l’adresse et ta connexion, puis réessaie.',
    errBlocked: 'Utilise l’adresse publique de ta plateforme de cours, pas une adresse locale ou de réseau privé.',
    errScan: 'Tiwi n’a pas pu analyser cette page. Ouvre la page d’un cours dans la fenêtre de connexion, puis réessaie.',
    errSelect: 'Sélectionne au moins un fichier à télécharger.',
    errDownload: 'Échec du téléchargement.',
  },
};

let currentLang = detectLang();
let lastScan = null;
let lastPreDir = null;
let scanState = 'idle';
let loginId = null;
let closedLoginId = null;
let lastDownloadRes = null;

function t() {
  return I18N[currentLang];
}

function fmt(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

const urlInput = document.getElementById('lms-url');
const openLoginBtn = document.getElementById('open-login-btn');
const scanBtn = document.getElementById('scan-btn');
const scanMeta = document.getElementById('scan-meta');
const linksWrap = document.getElementById('links-wrap');
const linksList = document.getElementById('links-list');
const courseSelect = document.getElementById('course-select');
const toggleAllBtn = document.getElementById('toggle-all-btn');
const downloadBtn = document.getElementById('download-btn');
const errorBox = document.getElementById('error-box');
const doneCard = document.getElementById('done-card');
const doneSummary = document.getElementById('done-summary');
const openPreBtn = document.getElementById('open-pre-btn');
const closeBtn = document.getElementById('close-btn');

function showError(msg) {
  errorBox.querySelector('span').textContent = msg;
  errorBox.hidden = !msg;
  if (msg) errorBox.scrollIntoView({ block: 'nearest' });
}

function clearScan(state) {
  scanState = state;
  lastScan = null;
  linksWrap.hidden = true;
  linksList.innerHTML = '';
  renderScanMeta();
}

function renderScanMeta() {
  if (scanState === 'opened') scanMeta.textContent = t().scanOpened;
  else if (scanState === 'closed') scanMeta.textContent = t().scanClosed;
  else if (scanState === 'none' && lastScan) scanMeta.textContent = fmt(t().scanNone, { title: lastScan.title });
  else if (scanState === 'found' && lastScan) scanMeta.textContent = fmt(t().scanFound, { n: lastScan.links.length, title: lastScan.title });
  else scanMeta.innerHTML = t().scanIdle;
}

function renderDoneSummary() {
  if (!lastDownloadRes) return;
  const failNote = lastDownloadRes.failed.length ? fmt(t().failNote, { n: lastDownloadRes.failed.length }) : '';
  doneSummary.textContent = fmt(t().doneSummary, { downloaded: lastDownloadRes.downloaded, failNote });
}

function applyLang() {
  document.documentElement.lang = currentLang;
  document.title = t().pageTitle;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key in t()) el.textContent = t()[key];
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    if (key in t()) el.innerHTML = t()[key];
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key in t()) el.setAttribute('aria-label', t()[key]);
  });
  renderScanMeta();
  renderDoneSummary();
}

async function init() {
  applyLang();

  try {
    const courses = await window.atelierInstaller.lmsGetCourses();
    courseSelect.innerHTML = '';
    if (!courses.length) {
      const opt = document.createElement('option');
      opt.value = 'general';
      opt.textContent = 'general';
      courseSelect.appendChild(opt);
      return;
    }
    for (const c of courses) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.code} — ${c.title}`;
      courseSelect.appendChild(opt);
    }
  } catch {
    // Allow static previews outside Electron
  }
}

window.atelierInstaller?.onLmsClosed((id) => {
  closedLoginId = id;
  if (id !== loginId) return;
  loginId = null;
  scanBtn.disabled = true;
  clearScan('closed');
});

openLoginBtn.addEventListener('click', async () => {
  showError('');
  const url = urlInput.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    showError(t().errUrl);
    return;
  }
  openLoginBtn.disabled = scanBtn.disabled = true;
  linksWrap.hidden = true;
  try {
    const result = await window.atelierInstaller.lmsOpen(url);
    if (!result.ok) {
      showError(result.reason === 'invalid' ? t().errUrl : result.reason === 'blocked' ? t().errBlocked : t().errOpen);
    } else if (result.id === closedLoginId) {
      clearScan('closed');
    } else {
      loginId = result.id;
      clearScan('opened');
    }
  } catch {
    showError(t().errOpen);
  } finally {
    openLoginBtn.disabled = false;
    scanBtn.disabled = loginId === null;
    linksWrap.hidden = scanState !== 'found';
  }
});

scanBtn.addEventListener('click', async () => {
  showError('');
  const id = loginId;
  openLoginBtn.disabled = scanBtn.disabled = true;
  clearScan('opened');
  scanBtn.textContent = t().scanningBtn;
  try {
    const res = await window.atelierInstaller.lmsScan();
    if (loginId !== id) return;
    lastScan = res;
    if (!res.links.length) {
      scanState = 'none';
      renderScanMeta();
      return;
    }
    scanState = 'found';
    renderScanMeta();
    for (const item of res.links) {
      const label = document.createElement('label');
      label.className = 'tiwi-checkbox';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.dataset.url = item.url;
      cb.dataset.label = item.label;
      const span = document.createElement('span');
      span.textContent = item.label;
      label.append(cb, span);
      linksList.appendChild(label);
    }
    linksWrap.hidden = false;
  } catch {
    if (loginId === id) showError(t().errScan);
  } finally {
    openLoginBtn.disabled = false;
    scanBtn.disabled = loginId === null;
    scanBtn.textContent = t().scanBtn;
  }
});

toggleAllBtn.addEventListener('click', () => {
  const cbs = [...linksList.querySelectorAll('input[type="checkbox"]')];
  const allChecked = cbs.every((c) => c.checked);
  for (const cb of cbs) cb.checked = !allChecked;
});

downloadBtn.addEventListener('click', async () => {
  showError('');
  const selected = [...linksList.querySelectorAll('input[type="checkbox"]:checked')].map((cb) => ({
    url: cb.dataset.url,
    label: cb.dataset.label,
  }));
  if (!selected.length) {
    showError(t().errSelect);
    return;
  }
  downloadBtn.disabled = true;
  downloadBtn.textContent = t().downloadingBtn;
  try {
    const res = await window.atelierInstaller.lmsDownload({
      courseId: courseSelect.value,
      items: selected,
      pageTitle: lastScan?.title || '',
      pageUrl: lastScan?.url || '',
      pageNotes: lastScan?.notes || '',
    });
    lastPreDir = res.preDir;
    lastDownloadRes = res;
    renderDoneSummary();
    doneCard.hidden = false;
  } catch {
    showError(t().errDownload);
  } finally {
    downloadBtn.disabled = false;
    downloadBtn.textContent = t().downloadBtn;
  }
});

openPreBtn.addEventListener('click', () => {
  if (lastPreDir) window.atelierInstaller.openWorkspaceFolder(lastPreDir);
});

closeBtn.addEventListener('click', () => {
  window.close();
});

init();

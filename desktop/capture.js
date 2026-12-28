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

let lastScan = null;
let lastPreDir = null;

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
}

async function init() {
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
}

openLoginBtn.addEventListener('click', async () => {
  showError('');
  const url = urlInput.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    showError('Enter a valid http:// or https:// URL for your Moodle / LMS page.');
    return;
  }
  try {
    await window.atelierInstaller.lmsOpen(url);
    scanBtn.disabled = false;
    scanMeta.textContent = 'Login window opened. Sign in manually, navigate to a course page, then click "Scan Current Page".';
  } catch (err) {
    showError(err.message || 'Could not open login window.');
  }
});

scanBtn.addEventListener('click', async () => {
  showError('');
  scanBtn.disabled = true;
  scanBtn.textContent = 'Scanning…';
  try {
    const res = await window.atelierInstaller.lmsScan();
    lastScan = res;
    linksList.innerHTML = '';
    if (!res.links.length) {
      scanMeta.textContent = `Scanned "${res.title}" — no downloadable links found on this page.`;
      linksWrap.hidden = true;
      return;
    }
    scanMeta.textContent = `Found ${res.links.length} file link(s) on "${res.title}".`;
    for (const item of res.links) {
      const label = document.createElement('label');
      label.className = 'skill-option';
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
  } catch (err) {
    showError(err.message || 'Failed to scan current page.');
  } finally {
    scanBtn.disabled = false;
    scanBtn.textContent = 'Scan Current Page';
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
    showError('Select at least one file to download.');
    return;
  }
  downloadBtn.disabled = true;
  downloadBtn.textContent = 'Downloading & preprocessing…';
  try {
    const res = await window.atelierInstaller.lmsDownload({
      courseId: courseSelect.value,
      items: selected,
      pageTitle: lastScan?.title || '',
      pageUrl: lastScan?.url || '',
      pageNotes: lastScan?.notes || '',
    });
    lastPreDir = res.preDir;
    const failNote = res.failed.length ? ` (${res.failed.length} skipped/failed)` : '';
    doneSummary.textContent = `Downloaded ${res.downloaded} file(s)${failNote} and generated COURSE-INDEX.md + PREPARED-FOR-AI.md.`;
    doneCard.hidden = false;
  } catch (err) {
    showError(err.message || 'Download failed.');
  } finally {
    downloadBtn.disabled = false;
    downloadBtn.textContent = 'Download & Preprocess Selected';
  }
});

openPreBtn.addEventListener('click', () => {
  if (lastPreDir) window.atelierInstaller.openWorkspaceFolder(lastPreDir);
});

closeBtn.addEventListener('click', () => {
  window.close();
});

init();

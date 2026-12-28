const form = document.getElementById('wizard-form');
const workspaceInput = document.getElementById('workspaceDir');
const pickFolderBtn = document.getElementById('pick-folder-btn');
const addCourseBtn = document.getElementById('add-course-btn');
const coursesList = document.getElementById('courses-list');
const skillsList = document.getElementById('skills-list');
const errorBox = document.getElementById('error-box');
const submitBtn = document.getElementById('submit-btn');
const launchExistingBtn = document.getElementById('launch-existing-btn');
const resultCard = document.getElementById('result-card');
const resultSummary = document.getElementById('result-summary');
const openFolderBtn = document.getElementById('open-folder-btn');
const openCaptureBtn = document.getElementById('open-capture-btn');
const launchAppBtn = document.getElementById('launch-app-btn');

let lastCreatedDir = null;

function isoDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
}

function createCourseRow(defaults = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'course-item';

  const head = document.createElement('div');
  head.className = 'course-item-head';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = 'Course';
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn danger';
  removeBtn.textContent = 'Remove';
  removeBtn.addEventListener('click', () => {
    if (coursesList.children.length > 1) wrapper.remove();
  });
  head.append(titleSpan, removeBtn);

  const grid1 = document.createElement('div');
  grid1.className = 'grid-3';
  grid1.append(
    makeInput('Code', 'code', defaults.code || 'CS101', 'text', true),
    makeInput('Title', 'title', defaults.title || 'Course Title', 'text', true),
    makeInput('Professor', 'professor', defaults.professor || 'Prof. TBA', 'text', false)
  );

  const grid2 = document.createElement('div');
  grid2.className = 'grid-3';
  grid2.style.marginTop = '8px';
  grid2.append(
    makeInput('Exam date', 'examDate', defaults.examDate || isoDateOffset(21), 'date', true),
    makeInput('Start time', 'timeStart', defaults.timeStart || '09:00', 'time', true),
    makeInput('End time', 'timeEnd', defaults.timeEnd || '12:00', 'time', true)
  );

  const grid3 = document.createElement('div');
  grid3.className = 'grid-3';
  grid3.style.marginTop = '8px';
  grid3.append(
    makeInput('Room', 'room', defaults.room || 'Room A.01', 'text', false),
    makeSelect('Format', 'format', ['Written', 'Oral'], defaults.format || 'Written'),
    makeInput('Conditions', 'conditions', defaults.conditions || 'Closed book', 'text', false)
  );

  const tbaWrap = document.createElement('label');
  tbaWrap.className = 'skill-option';
  tbaWrap.style.marginTop = '8px';
  const tbaCb = document.createElement('input');
  tbaCb.type = 'checkbox';
  tbaCb.name = 'examTba';
  tbaCb.checked = Boolean(defaults.examTba);
  const tbaText = document.createElement('span');
  tbaText.textContent = 'Exam date not announced yet (TBA)';
  tbaText.className = 'skill-meta';
  tbaWrap.append(tbaCb, tbaText);

  const syncTba = () => {
    const disabled = tbaCb.checked;
    for (const fieldName of ['examDate', 'timeStart', 'timeEnd']) {
      const inp = grid2.querySelector(`[name="${fieldName}"]`);
      if (inp) {
        inp.disabled = disabled;
        inp.required = !disabled;
      }
    }
  };
  tbaCb.addEventListener('change', syncTba);
  syncTba();

  wrapper.append(head, grid1, grid2, grid3, tbaWrap);
  coursesList.appendChild(wrapper);
}

function makeInput(labelText, name, value, type, required) {
  const label = document.createElement('label');
  label.className = 'field';
  const span = document.createElement('span');
  span.textContent = labelText;
  const input = document.createElement('input');
  input.type = type;
  input.name = name;
  input.value = value;
  if (required) input.required = true;
  label.append(span, input);
  return label;
}

function makeSelect(labelText, name, options, selected) {
  const label = document.createElement('label');
  label.className = 'field';
  const span = document.createElement('span');
  span.textContent = labelText;
  const select = document.createElement('select');
  select.name = name;
  for (const optVal of options) {
    const opt = document.createElement('option');
    opt.value = optVal;
    opt.textContent = optVal;
    if (optVal === selected) opt.selected = true;
    select.appendChild(opt);
  }
  label.append(span, select);
  return label;
}

async function init() {
  document.getElementById('periodStart').value = isoDateOffset(0);
  document.getElementById('periodEnd').value = isoDateOffset(21);
  createCourseRow({ code: 'CS101', title: 'Introduction to Computer Science', professor: 'Prof. TBA' });

  const status = await window.atelierInstaller.getStatus();
  if (status.workspacePath) {
    workspaceInput.value = status.workspacePath;
    launchExistingBtn.hidden = false;
  }

  for (const opt of status.skillOptions) {
    const label = document.createElement('label');
    label.className = 'skill-option';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.name = 'skillTarget';
    cb.value = opt.id;
    cb.checked = opt.exists || opt.id === 'agents';
    const textWrap = document.createElement('span');
    textWrap.textContent = opt.label;
    const meta = document.createElement('span');
    meta.className = 'skill-meta';
    meta.textContent = opt.exists ? ' (detected)' : '';
    textWrap.appendChild(meta);
    label.append(cb, textWrap);
    skillsList.appendChild(label);
  }
}

pickFolderBtn.addEventListener('click', async () => {
  try {
    const chosen = await window.atelierInstaller.pickFolder();
    if (chosen) workspaceInput.value = chosen;
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to open folder picker.');
  }
});

addCourseBtn.addEventListener('click', () => {
  createCourseRow({ code: '', title: '', professor: '' });
});

launchExistingBtn.addEventListener('click', async () => {
  try {
    await window.atelierInstaller.launchApp();
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to launch Kibo.');
  }
});

openFolderBtn.addEventListener('click', async () => {
  try {
    if (lastCreatedDir) await window.atelierInstaller.openWorkspaceFolder(lastCreatedDir);
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to open workspace folder.');
  }
});

openCaptureBtn.addEventListener('click', async () => {
  try {
    await window.atelierInstaller.openCapture();
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to open capture window.');
  }
});

launchAppBtn.addEventListener('click', async () => {
  try {
    await window.atelierInstaller.launchApp();
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to launch Kibo.');
  }
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError('');

  const courses = [...coursesList.querySelectorAll('.course-item')].map((item) => {
    const val = (name) => item.querySelector(`[name="${name}"]`).value.trim();
    const isTba = item.querySelector('[name="examTba"]').checked;
    return {
      code: val('code'),
      title: val('title'),
      professor: val('professor'),
      examDate: isTba ? 'TBA' : val('examDate'),
      timeStart: isTba ? '09:00' : val('timeStart'),
      timeEnd: isTba ? '12:00' : val('timeEnd'),
      room: val('room'),
      format: val('format'),
      conditions: val('conditions'),
    };
  });

  const skillTargets = [...skillsList.querySelectorAll('input[name="skillTarget"]:checked')].map(
    (cb) => cb.value
  );

  const payload = {
    workspaceDir: workspaceInput.value.trim(),
    appName: document.getElementById('appName').value.trim(),
    termBadge: document.getElementById('termBadge').value.trim(),
    periodStart: document.getElementById('periodStart').value.trim(),
    periodEnd: document.getElementById('periodEnd').value.trim(),
    schedulePreset: document.getElementById('schedulePreset').value,
    commuteMin: Number(document.getElementById('commuteMin').value || 0),
    courses,
    skillTargets,
  };

  submitBtn.disabled = true;
  submitBtn.textContent = 'Preparing workspace…';

  try {
    const res = await window.atelierInstaller.prepareWorkspace(payload);
    lastCreatedDir = res.workspaceDir;
    const skillText = res.installedSkills.length
      ? ` Installed AI skill in ${res.installedSkills.length} location(s).`
      : '';
    resultSummary.textContent = `Created ${res.coursesCreated.join(', ')} in ${res.workspaceDir}.${skillText}`;
    form.hidden = true;
    resultCard.hidden = false;
  } catch (err) {
    showError(err && err.message ? err.message : 'Failed to prepare workspace.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Prepare My Kibo Workspace';
  }
});

init();

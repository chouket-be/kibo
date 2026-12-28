const PROVIDERS = [
  {
    id: 'none',
    name: 'No agent',
    tag: 'Manual / .ics',
    desc: 'Use Kibo on its own without installing anything.',
    skillTarget: null,
    title: 'Using Kibo without any agent',
    steps: [
      'Click <strong>Prepare My Kibo Workspace</strong> below to create your study desk.',
      'Open Kibo and import your <code>.ics</code> timetable or add courses manually.',
      'Use the built-in planner, flashcards, error notebook, and notes right away. You can connect an agent later anytime from the <strong>Import / Agents</strong> tab.',
    ],
  },
  {
    id: 'claude',
    name: 'Claude Code',
    tag: '1-click skill',
    desc: 'Anthropic coding agent in your terminal.',
    skillTarget: 'claude',
    title: 'How to set up Claude Code (3 steps)',
    steps: [
      'Keep the box below checked so Kibo copies <code>SKILL.md</code> into <code>~/.claude/skills/kibo/</code> automatically.',
      'Open a terminal in your new Kibo folder and launch <code>claude</code>.',
      'Paste the ready-to-copy prompt shown on the next screen — Claude Code reads your PDFs in <code>sources/</code> and fills Kibo for you.',
    ],
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    tag: '1-click skill',
    desc: 'OpenAI coding agent in your terminal.',
    skillTarget: 'codex',
    title: 'How to set up Codex CLI (3 steps)',
    steps: [
      'Keep the box below checked so Kibo copies <code>SKILL.md</code> into <code>~/.codex/skills/kibo/</code> automatically.',
      'Open a terminal in your new Kibo folder and launch <code>codex</code>.',
      'Paste the ready-to-copy prompt shown on the next screen — Codex reads your files in <code>sources/</code> and updates <code>workspace-bundle.json</code>.',
    ],
  },
  {
    id: 'agents',
    name: 'Antigravity',
    tag: '1-click skill',
    desc: 'Google Antigravity / .agents tools.',
    skillTarget: 'agents',
    title: 'How to set up Antigravity (3 steps)',
    steps: [
      'Keep the box below checked so Kibo copies <code>SKILL.md</code> into <code>~/.agents/skills/kibo/</code> automatically.',
      'Open your new Kibo workspace folder inside Antigravity.',
      'Paste the ready-to-copy prompt shown on the next screen and let it organize your courses and chapters.',
    ],
  },
  {
    id: 'ide',
    name: 'Cursor / Windsurf',
    tag: 'Editor rules',
    desc: 'Add Kibo instructions to your code editor.',
    skillTarget: null,
    title: 'How to set up Cursor / Windsurf / Copilot (3 steps)',
    steps: [
      'Open your new Kibo workspace folder in your editor.',
      'Copy <code>skills/kibo/SKILL.md</code> into your editor rules (for example <code>.cursor/rules/kibo.mdc</code> or <code>.github/copilot-instructions.md</code>).',
      'Open your editor’s agent chat and paste the ready-to-copy prompt shown on the next screen.',
    ],
  },
  {
    id: 'web',
    name: 'Web chat',
    tag: 'No terminal',
    desc: 'Claude, ChatGPT, or Gemini in your browser.',
    skillTarget: null,
    title: 'How to use a web chat (no terminal needed)',
    steps: [
      'Drop your PDFs into <code>sources/</code> (or use <strong>Capture from Moodle / LMS</strong> on the next screen to build <code>PREPARED-FOR-AI.md</code>).',
      'In your browser chat, attach your syllabus/PDFs along with <code>skills/kibo/SKILL.md</code> and <code>SCHEMA.md</code> from your workspace folder.',
      'Paste the prompt shown on the next screen, then drop the generated <code>.json</code> file into Kibo’s <strong>Import / Agents</strong> tab.',
    ],
  },
];

const state = {
  step: 1,
  theme: 'light',
  entryMode: 'exam',
  courseMode: 'agent',
  providerId: 'claude',
  autoInstallSkill: true,
  skillOptions: [],
  lastCreatedDir: null,
  lastCoursesCreated: [],
  lastInstalledSkills: [],
};

const workspaceInput = document.getElementById('workspaceDir');
const pickFolderBtn = document.getElementById('pick-folder-btn');
const launchExistingBtn = document.getElementById('launch-existing-btn');
const appNameInput = document.getElementById('appName');
const termBadgeInput = document.getElementById('termBadge');
const periodStartInput = document.getElementById('periodStart');
const periodEndInput = document.getElementById('periodEnd');
const schedulePresetSelect = document.getElementById('schedulePreset');
const commuteMinInput = document.getElementById('commuteMin');
const coursesList = document.getElementById('courses-list');
const addCourseBtn = document.getElementById('add-course-btn');
const courseModeNote = document.getElementById('course-mode-note');
const manualCoursesWrap = document.getElementById('manual-courses-wrap');
const providerGrid = document.getElementById('provider-grid');
const providerGuide = document.getElementById('provider-guide');
const submitBtn = document.getElementById('submit-btn');
const resultSummary = document.getElementById('result-summary');
const readyGuide = document.getElementById('ready-guide');

function isoDateOffset(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function showError(step, msg) {
  const box = document.getElementById(`error-step${step}`);
  if (!box) return;
  box.textContent = msg;
  box.hidden = !msg;
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-set-theme') === theme));
  });
}

function goToStep(step) {
  state.step = step;
  document.querySelectorAll('.step-panel').forEach((panel) => {
    panel.hidden = Number(panel.getAttribute('data-step')) !== step;
  });
  document.querySelectorAll('[data-step-indicator]').forEach((pill) => {
    const n = Number(pill.getAttribute('data-step-indicator'));
    pill.classList.toggle('active', n === step);
    pill.classList.toggle('done', n < step);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyEntryMode(mode) {
  state.entryMode = mode;
  document.querySelectorAll('[data-entry-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-entry-mode') === mode));
  });
  if (mode === 'semester') {
    schedulePresetSelect.value = 'semester';
    periodStartInput.value = isoDateOffset(0);
    periodEndInput.value = isoDateOffset(90);
    // Default new/existing blank courses to TBA during the semester
    coursesList.querySelectorAll('[name="examTba"]').forEach((cb) => {
      cb.checked = true;
      cb.dispatchEvent(new Event('change'));
    });
  } else {
    schedulePresetSelect.value = 'blocus';
    periodStartInput.value = isoDateOffset(0);
    periodEndInput.value = isoDateOffset(21);
  }
}

function applyCourseMode(mode) {
  state.courseMode = mode;
  document.querySelectorAll('[data-course-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-course-mode') === mode));
  });
  manualCoursesWrap.hidden = mode !== 'manual';
  if (mode === 'agent') {
    courseModeNote.hidden = false;
    courseModeNote.innerHTML =
      'Your workspace will start clean with a <code>sources/</code> folder ready for your PDFs. On the final screen, you will get a ready-to-copy prompt for your agent.';
    if (state.providerId === 'none') {
      state.providerId = 'claude';
      renderProviders();
    }
  } else if (mode === 'none') {
    courseModeNote.hidden = false;
    courseModeNote.textContent =
      'Your workspace will start clean and ready to use without any agent. Import your .ics timetable or add courses anytime inside Kibo.';
    state.providerId = 'none';
    renderProviders();
  } else {
    courseModeNote.hidden = true;
    if (coursesList.children.length === 0) {
      createCourseRow({ code: '', title: '', professor: '', examTba: state.entryMode === 'semester' });
    }
  }
}

function makeInput(labelText, name, value, type, placeholder = '') {
  const label = document.createElement('label');
  label.className = 'field';
  const span = document.createElement('span');
  span.textContent = labelText;
  const input = document.createElement('input');
  input.type = type;
  input.name = name;
  input.value = value;
  if (placeholder) input.placeholder = placeholder;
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
  removeBtn.addEventListener('click', () => wrapper.remove());
  head.append(titleSpan, removeBtn);

  const gridMain = document.createElement('div');
  gridMain.className = 'grid-3';
  gridMain.append(
    makeInput('Code', 'code', defaults.code || '', 'text', 'e.g. CS101'),
    makeInput('Title', 'title', defaults.title || '', 'text', 'Course name'),
    makeInput('Exam date', 'examDate', defaults.examDate || isoDateOffset(21), 'date')
  );

  const tbaWrap = document.createElement('label');
  tbaWrap.className = 'inline-check';
  const tbaCb = document.createElement('input');
  tbaCb.type = 'checkbox';
  tbaCb.name = 'examTba';
  tbaCb.checked = Boolean(defaults.examTba);
  const tbaText = document.createElement('span');
  tbaText.textContent = 'Exam date not announced yet (TBA)';
  tbaWrap.append(tbaCb, tbaText);

  const details = document.createElement('details');
  details.className = 'more-box';
  const summary = document.createElement('summary');
  summary.textContent = 'Optional details (time, professor, room, format)';
  const detailGrid1 = document.createElement('div');
  detailGrid1.className = 'grid-3';
  detailGrid1.append(
    makeInput('Start time', 'timeStart', defaults.timeStart || '09:00', 'time'),
    makeInput('End time', 'timeEnd', defaults.timeEnd || '12:00', 'time'),
    makeInput('Professor', 'professor', defaults.professor || '', 'text', 'Prof. TBA')
  );
  const detailGrid2 = document.createElement('div');
  detailGrid2.className = 'grid-3 subtle-inline';
  detailGrid2.append(
    makeInput('Room', 'room', defaults.room || '', 'text', 'TBA'),
    makeSelect('Format', 'format', ['Written', 'Oral'], defaults.format || 'Written'),
    makeInput('Conditions', 'conditions', defaults.conditions || '', 'text', 'Closed book')
  );
  details.append(summary, detailGrid1, detailGrid2);

  const syncTba = () => {
    const disabled = tbaCb.checked;
    for (const fieldName of ['examDate', 'timeStart', 'timeEnd']) {
      const inp = wrapper.querySelector(`[name="${fieldName}"]`);
      if (inp) inp.disabled = disabled;
    }
  };
  tbaCb.addEventListener('change', syncTba);
  syncTba();

  wrapper.append(head, gridMain, tbaWrap, details);
  coursesList.appendChild(wrapper);
}

function renderProviders() {
  providerGrid.innerHTML = '';
  for (const p of PROVIDERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-card';
    btn.setAttribute('aria-pressed', String(state.providerId === p.id));
    btn.innerHTML = `
      <span class="choice-title">${p.name}</span>
      <span class="choice-desc">${p.desc}</span>
      <span class="choice-tag">${p.tag}</span>
    `;
    btn.addEventListener('click', () => {
      state.providerId = p.id;
      state.autoInstallSkill = Boolean(p.skillTarget);
      renderProviders();
    });
    providerGrid.appendChild(btn);
  }

  const active = PROVIDERS.find((p) => p.id === state.providerId) || PROVIDERS[0];
  const stepsHtml = active.steps.map((s) => `<li>${s}</li>`).join('');
  const skillMeta = active.skillTarget
    ? state.skillOptions.find((o) => o.id === active.skillTarget)
    : null;
  const detectedLabel = skillMeta && skillMeta.exists ? ' (detected on this computer)' : '';

  const installBoxHtml = active.skillTarget
    ? `
      <label class="skill-install-row">
        <input id="auto-install-skill" type="checkbox" ${state.autoInstallSkill ? 'checked' : ''} />
        <span>Automatically install Kibo skill for <strong>${active.name}</strong>${detectedLabel}</span>
      </label>
    `
    : '';

  providerGuide.innerHTML = `
    <h3>${active.title}</h3>
    <ol>${stepsHtml}</ol>
    ${installBoxHtml}
  `;

  const cb = document.getElementById('auto-install-skill');
  if (cb) {
    cb.addEventListener('change', () => {
      state.autoInstallSkill = cb.checked;
    });
  }
}

function buildStarterPrompt() {
  const modeLabel =
    state.entryMode === 'semester'
      ? 'during the semester (weekly pace, exams may be TBA)'
      : 'for an exam revision period (blocus)';
  const courseClause =
    state.lastCoursesCreated.length > 0
      ? `My starter courses are already created: ${state.lastCoursesCreated.join(', ')}. Keep existing IDs stable and populate each course from sources/<course>/`
      : 'No courses are configured yet. Read my syllabus/PDFs in sources/ and generate the complete term-bundle (courses, exams, schedule) first, then author one chapter at a time';
  return `Use the kibo skill (skills/kibo/SKILL.md) and SCHEMA.md in this workspace.
I am using Kibo ${modeLabel}.
${courseClause}.
Write the updated workspace-bundle.json (no build step needed).`;
}

function renderReadyGuide() {
  const usingAgent = state.providerId !== 'none';
  if (!usingAgent) {
    readyGuide.innerHTML = `
      <div class="guide-card">
        <div class="guide-card-head"><span class="guide-num">1</span><h3>Open Kibo</h3></div>
        <p>Click <strong>Launch Kibo →</strong> below. Everything runs locally on your computer with zero account required.</p>
      </div>
      <div class="guide-card">
        <div class="guide-card-head"><span class="guide-num">2</span><h3>Import your timetable or add courses</h3></div>
        <p>Drop your university <code>.ics</code> calendar file in the Schedule view, or add courses and notes directly.</p>
      </div>
      <div class="guide-card">
        <div class="guide-card-head"><span class="guide-num">3</span><h3>Connect an agent later (optional)</h3></div>
        <p>Whenever you want help turning PDFs into flashcards and quizzes, open the <strong>Import / Agents</strong> tab inside Kibo.</p>
      </div>
    `;
    return;
  }

  const provider = PROVIDERS.find((p) => p.id === state.providerId) || PROVIDERS[1];
  const prompt = buildStarterPrompt();
  const weeklyPrompt =
    'Use the kibo skill (skills/kibo/SKILL.md) to add this week’s new files from sources/ without renaming any existing chapter or question IDs.';
  const synthPrompt =
    'Export a 1-file synthesis pack from Kibo (Course → Export synthesis pack) and attach it here to build a concise exam cheat sheet focused on my open errors.';

  readyGuide.innerHTML = `
    <div class="guide-card">
      <div class="guide-card-head"><span class="guide-num">1</span><h3>Gather your course files</h3></div>
      <p>Drop your lecture PDFs, exercises, and syllabus inside <code>sources/</code>, or click <strong>Capture from Moodle / LMS</strong> below to download them safely.</p>
    </div>
    <div class="guide-card">
      <div class="guide-card-head"><span class="guide-num">2</span><h3>Run ${provider.name} with this prompt</h3></div>
      <p>${provider.id === 'web' ? 'Attach your PDFs + <code>skills/kibo/SKILL.md</code> + <code>SCHEMA.md</code>, then paste:' : 'Open your workspace folder in ' + provider.name + ' and paste:'}</p>
      <pre class="prompt-box" id="starter-prompt-box"></pre>
      <div class="btn-row">
        <button type="button" class="btn small primary" id="copy-starter-prompt">Copy prompt</button>
        <span id="copy-feedback" class="copy-feedback" hidden>Copied!</span>
      </div>
      <details class="more-box">
        <summary>How to use your agent afterwards (weekly updates &amp; exam synthesis)</summary>
        <p style="margin-top:4px;"><strong>Every week:</strong> add new PDFs to <code>sources/</code> and ask: <code>${weeklyPrompt}</code></p>
        <p style="margin-bottom:0;"><strong>Before the exam:</strong> ${synthPrompt}</p>
      </details>
    </div>
    <div class="guide-card">
      <div class="guide-card-head"><span class="guide-num">3</span><h3>Launch Kibo</h3></div>
      <p>No build step needed: Kibo reloads live from <code>workspace-bundle.json</code>.</p>
    </div>
  `;

  const box = document.getElementById('starter-prompt-box');
  if (box) box.textContent = prompt;
  const copyBtn = document.getElementById('copy-starter-prompt');
  const feedback = document.getElementById('copy-feedback');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(prompt);
        if (feedback) {
          feedback.hidden = false;
          setTimeout(() => (feedback.hidden = true), 1800);
        }
      } catch {
        if (box) {
          const range = document.createRange();
          range.selectNodeContents(box);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
    });
  }
}

function collectManualCourses() {
  const items = [...coursesList.querySelectorAll('.course-item')];
  const courses = [];
  for (const item of items) {
    const val = (name) => item.querySelector(`[name="${name}"]`)?.value.trim() || '';
    const code = val('code');
    const title = val('title');
    if (!code && !title) continue;
    if (!code || !title) {
      throw new Error('Each course row needs both a code and a title (or click Remove).');
    }
    const isTba = Boolean(item.querySelector('[name="examTba"]')?.checked);
    courses.push({
      code,
      title,
      professor: val('professor') || 'TBA',
      examDate: isTba ? 'TBA' : val('examDate'),
      timeStart: isTba ? '09:00' : val('timeStart') || '09:00',
      timeEnd: isTba ? '12:00' : val('timeEnd') || '12:00',
      room: val('room') || 'TBA',
      format: val('format') || 'Written',
      conditions: val('conditions') || 'Check syllabus',
    });
  }
  return courses;
}

async function init() {
  periodStartInput.value = isoDateOffset(0);
  periodEndInput.value = isoDateOffset(21);

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.getAttribute('data-set-theme')));
  });
  document.querySelectorAll('[data-entry-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyEntryMode(btn.getAttribute('data-entry-mode')));
  });
  document.querySelectorAll('[data-course-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyCourseMode(btn.getAttribute('data-course-mode')));
  });

  addCourseBtn.addEventListener('click', () => {
    createCourseRow({ code: '', title: '', professor: '', examTba: state.entryMode === 'semester' });
  });

  document.getElementById('next-to-2').addEventListener('click', () => {
    showError(1, '');
    if (!workspaceInput.value.trim()) {
      showError(1, 'Please choose a folder for your Kibo workspace first.');
      return;
    }
    if (!periodStartInput.value || !periodEndInput.value || periodStartInput.value > periodEndInput.value) {
      showError(1, 'Check your start and end dates under "More options".');
      return;
    }
    goToStep(2);
  });

  document.getElementById('back-to-1').addEventListener('click', () => goToStep(1));
  document.getElementById('next-to-3').addEventListener('click', () => {
    showError(2, '');
    if (state.courseMode === 'manual') {
      try {
        collectManualCourses();
      } catch (err) {
        showError(2, err.message);
        return;
      }
    }
    goToStep(3);
  });
  document.getElementById('back-to-2').addEventListener('click', () => goToStep(2));

  pickFolderBtn.addEventListener('click', async () => {
    try {
      const chosen = await window.atelierInstaller.pickFolder();
      if (chosen) {
        workspaceInput.value = chosen;
        showError(1, '');
      }
    } catch (err) {
      showError(1, err && err.message ? err.message : 'Failed to open folder picker.');
    }
  });

  launchExistingBtn.addEventListener('click', async () => {
    try {
      await window.atelierInstaller.launchApp();
    } catch (err) {
      showError(state.step, err && err.message ? err.message : 'Failed to launch Kibo.');
    }
  });

  document.getElementById('open-folder-btn').addEventListener('click', async () => {
    if (state.lastCreatedDir) {
      await window.atelierInstaller.openWorkspaceFolder(state.lastCreatedDir);
    }
  });

  document.getElementById('open-capture-btn').addEventListener('click', async () => {
    await window.atelierInstaller.openCapture();
  });

  document.getElementById('launch-app-btn').addEventListener('click', async () => {
    await window.atelierInstaller.launchApp();
  });

  submitBtn.addEventListener('click', async () => {
    showError(3, '');
    let courses = [];
    if (state.courseMode === 'manual') {
      try {
        courses = collectManualCourses();
      } catch (err) {
        showError(3, err.message);
        return;
      }
    }

    const activeProvider = PROVIDERS.find((p) => p.id === state.providerId) || PROVIDERS[0];
    const skillTargets =
      activeProvider.skillTarget && state.autoInstallSkill ? [activeProvider.skillTarget] : [];

    const payload = {
      workspaceDir: workspaceInput.value.trim(),
      appName: appNameInput.value.trim() || 'Kibo',
      termBadge: termBadgeInput.value.trim() || 'Spring 2027',
      periodStart: periodStartInput.value.trim(),
      periodEnd: periodEndInput.value.trim(),
      schedulePreset: schedulePresetSelect.value,
      entryMode: state.entryMode,
      theme: state.theme,
      commuteMin: Number(commuteMinInput.value || 0),
      courses,
      skillTargets,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Preparing workspace…';
    try {
      const res = await window.atelierInstaller.prepareWorkspace(payload);
      state.lastCreatedDir = res.workspaceDir;
      state.lastCoursesCreated = res.coursesCreated || [];
      state.lastInstalledSkills = res.installedSkills || [];

      const coursesText = state.lastCoursesCreated.length
        ? `Courses created: ${state.lastCoursesCreated.join(', ')}. `
        : 'Ready for your courses (0 added manually). ';
      const skillText = state.lastInstalledSkills.length
        ? `Skill installed in ${state.lastInstalledSkills.length} location(s).`
        : '';
      resultSummary.textContent = `${coursesText}Saved in ${res.workspaceDir}. ${skillText}`.trim();
      renderReadyGuide();
      goToStep(4);
    } catch (err) {
      showError(3, err && err.message ? err.message : 'Failed to prepare workspace.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Prepare My Kibo Workspace';
    }
  });

  renderProviders();

  try {
    const status = await window.atelierInstaller.getStatus();
    state.skillOptions = status.skillOptions || [];
    if (status.theme) applyTheme(status.theme);
    if (status.workspacePath) {
      workspaceInput.value = status.workspacePath;
      launchExistingBtn.hidden = false;
    } else if (status.defaultWorkspaceDir) {
      workspaceInput.value = status.defaultWorkspaceDir;
    }
    renderProviders();
  } catch {
    // Allow static previews outside Electron
  }
}

init();

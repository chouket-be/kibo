const LANG_KEY = 'kibo-lang';

function detectLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return typeof navigator !== 'undefined' && navigator.language && navigator.language.startsWith('fr') ? 'fr' : 'en';
}

const I18N = {
  en: {
    pageTitle: 'Kibo — Guided Setup',
    brandSub: 'Guided setup',
    themeGroupAria: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    langGroupAria: 'Language',
    openExisting: 'Open existing app',
    keepTitle: 'Keep this saved work?',
    keepLead: 'Kibo found a study folder from an earlier installation.',
    keepNote: 'If you start over, this folder stays on your computer, untouched.',
    keepBtn: 'Keep my work',
    startOverBtn: 'Start over',
    examModeTitle: 'Prepare your exams from your courses',
    examModeDesc: 'Kibo downloads your courses and your agents write chapters, cards and exercises. In French for now.',
    examModeBtn: 'Start exam mode',
    examModeOr: 'Or set everything up by hand below.',
    stepperAria: 'Setup steps',
    step1Nav: 'Your moment',
    step2Nav: 'Courses',
    step3Nav: 'Agent setup',
    step4Nav: 'Ready',
    step1Title: 'When are you starting?',
    step1Lead: 'Pick what fits today. You can adjust dates and rhythm anytime.',
    entryModeAria: 'Starting moment',
    entryExamTitle: 'Exam period / Blocus',
    entryExamDesc: 'Short, focused revision window with full-time study days (10:00–22:00).',
    entryExamTag: '3 weeks default',
    entrySemTitle: 'During the semester',
    entrySemDesc: 'Calm pace on weekday evenings and weekends. Exam dates can stay TBA.',
    entrySemTag: 'Full term default',
    workspaceLabel: 'Where should Kibo save your study folder?',
    workspacePlaceholder: 'Choose a folder…',
    pickFolder: 'Choose folder',
    moreOptions: 'More options (dates, rhythm, name, commute)',
    appNameLabel: 'App name',
    termBadgeLabel: 'Term badge',
    termBadgeDefault: 'Spring 2027',
    startDateLabel: 'Start date',
    endDateLabel: 'End date',
    rhythmLabel: 'Daily study rhythm',
    presetBlocus: 'Full-time blocus (10:00 – 22:00)',
    presetEarly: 'Early bird full-time (08:00 – 19:30)',
    presetSemester: 'During semester (evenings + weekends)',
    commuteLabel: 'One-way commute (min)',
    continueBtn: 'Continue',
    backBtn: 'Back',
    step2Title: 'How do you want to add your courses?',
    step2Lead: 'Every option works — you never have to type courses by hand if you prefer not to.',
    courseModeAria: 'Course setup mode',
    courseAgentTitle: 'Let my agent set up everything',
    courseAgentDesc: 'Skip manual forms. Your agent reads your syllabus or PDFs and creates all courses and chapters.',
    courseAgentTag: '0 manual fields',
    courseManualTitle: 'Add my courses now',
    courseManualDesc: 'Enter just a code and title (plus exam date or TBA). Add details later if you want.',
    courseManualTag: 'Quick form',
    courseNoneTitle: 'Start without an agent',
    courseNoneDesc: 'Create an empty desk and use Kibo directly — planner, .ics import, notes, and flashcards.',
    courseNoneTag: 'No agent needed',
    noteAgentHtml:
      'Your workspace will start clean with a <code>sources/</code> folder ready for your PDFs. On the final screen, you will get a ready-to-copy prompt for your agent.',
    noteNoneText:
      'Your workspace will start clean and ready to use without any agent. Import your .ics timetable or add courses anytime inside Kibo.',
    yourCourses: 'Your courses',
    addCourseBtn: 'Add course',
    courseRowLabel: 'Course',
    removeBtn: 'Remove',
    fieldCode: 'Code',
    fieldCodePlaceholder: 'e.g. CS101',
    fieldTitle: 'Title',
    fieldTitlePlaceholder: 'Course name',
    fieldExamDate: 'Exam date',
    examTbaLabel: 'Exam date not announced yet (TBA)',
    optionalDetails: 'Optional details (time, professor, room, format)',
    fieldStartTime: 'Start time',
    fieldEndTime: 'End time',
    fieldProfessor: 'Professor',
    fieldRoom: 'Room',
    fieldFormat: 'Format',
    formatWritten: 'Written',
    formatOral: 'Oral',
    fieldConditions: 'Conditions',
    fieldConditionsPlaceholder: 'Closed book',
    step3Title: 'Choose your agent (or skip)',
    step3Lead: 'Select the tool you use to see exact step-by-step setup instructions. Kibo also works 100% without any agent.',
    providerGridAria: 'Agent provider',
    prepareBtn: 'Prepare My Kibo Workspace',
    preparingBtn: 'Preparing workspace…',
    detectedLabel: ' (detected on this computer)',
    autoInstallPrefix: 'Automatically install Kibo skill for ',
    readyBadge: 'Workspace ready',
    step4Title: 'You’re all set',
    openFolderBtn: 'Open Workspace Folder',
    openCaptureBtn: 'Capture from Moodle / LMS',
    launchAppBtn: 'Launch Kibo',
    errNoFolder: 'Please choose a folder for your Kibo workspace first.',
    errBadDates: 'Check your start and end dates under "More options".',
    errCourseRow: 'Each course row needs both a code and a title (or click Remove).',
    errPickFolder: 'Failed to open folder picker.',
    errLaunch: 'Failed to launch Kibo.',
    errPrepare: 'Failed to prepare workspace.',
    summaryCoursesCreated: 'Courses created: {list}. ',
    summaryCoursesZero: 'Ready for your courses (0 added manually). ',
    summarySavedIn: 'Saved in {dir}. ',
    summarySkills: 'Skill installed in {n} location(s).',
    copyPromptBtn: 'Copy prompt',
    copiedFeedback: 'Copied!',
    providers: [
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
    ],
    readyNoAgentHtml: `
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">1</span><h3>Open Kibo</h3></div>
        <p>Click <strong>Launch Kibo</strong> below. Everything runs locally on your computer with zero account required.</p>
      </div>
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">2</span><h3>Import your timetable or add courses</h3></div>
        <p>Drop your university <code>.ics</code> calendar file in the Schedule view, or add courses and notes directly.</p>
      </div>
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">3</span><h3>Connect an agent later (optional)</h3></div>
        <p>Whenever you want help turning PDFs into flashcards and quizzes, open the <strong>Import / Agents</strong> tab inside Kibo.</p>
      </div>
    `,
    readyAgent1Title: 'Gather your course files',
    readyAgent1Body:
      'Drop your lecture PDFs, exercises, and syllabus inside <code>sources/</code>, or click <strong>Capture from Moodle / LMS</strong> below to download them safely.',
    readyAgent2Title: 'Run {name} with this prompt',
    readyAgent2Web: 'Attach your PDFs + <code>skills/kibo/SKILL.md</code> + <code>SCHEMA.md</code>, then paste:',
    readyAgent2Cli: 'Open your workspace folder in {name} and paste:',
    readyAgentMore: 'How to use your agent afterwards (weekly updates &amp; exam synthesis)',
    readyAgentWeeklyLabel: 'Every week:',
    readyAgentWeeklyIntro: 'add new PDFs to <code>sources/</code> and ask:',
    readyAgentSynthLabel: 'Before the exam:',
    readyAgentSynth:
      'Export a 1-file synthesis pack from Kibo (Course Export synthesis pack) and attach it here to build a concise exam cheat sheet focused on my open errors.',
    readyAgent3Title: 'Launch Kibo',
    readyAgent3Body: 'No build step needed: Kibo reloads live from <code>workspace-bundle.json</code>.',
    weeklyPrompt:
      'Use the kibo skill (skills/kibo/SKILL.md) to add this week’s new files from sources/ without renaming any existing chapter or question IDs.',
    starterModeSemester: 'during the semester (weekly pace, exams may be TBA)',
    starterModeExam: 'for an exam revision period (blocus)',
    starterCoursesSome:
      'My starter courses are already created: {list}. Keep existing IDs stable and populate each course from sources/<course>/',
    starterCoursesNone:
      'No courses are configured yet. Read my syllabus/PDFs in sources/ and generate the complete term-bundle (courses, exams, schedule) first, then author one chapter at a time',
    starterPrompt:
      'Use the kibo skill (skills/kibo/SKILL.md) and SCHEMA.md in this workspace.\nI am using Kibo {mode}.\n{courses}.\nWrite the updated workspace-bundle.json (no build step needed).',
  },
  fr: {
    pageTitle: 'Kibo — Configuration guidée',
    brandSub: 'Configuration guidée',
    themeGroupAria: 'Thème',
    themeLight: 'Clair',
    themeDark: 'Nuit',
    langGroupAria: 'Langue',
    openExisting: 'Ouvrir l’app existante',
    keepTitle: 'Voulez-vous garder cette sauvegarde\u00a0?',
    keepLead: 'Kibo a trouvé un dossier d’étude issu d’une installation précédente.',
    keepNote: 'Si vous recommencez, ce dossier reste sur votre ordinateur, intact.',
    keepBtn: 'Garder ma sauvegarde',
    startOverBtn: 'Recommencer à zéro',
    examModeTitle: 'Préparez vos examens à partir de vos cours',
    examModeDesc: 'Kibo télécharge vos cours, et vos agents écrivent les chapitres, les cartes et les exercices.',
    examModeBtn: 'Passer en mode examen',
    examModeOr: 'Ou réglez tout à la main ci-dessous.',
    stepperAria: 'Étapes de configuration',
    step1Nav: 'Votre moment',
    step2Nav: 'Cours',
    step3Nav: 'Configuration agent',
    step4Nav: 'Prêt',
    step1Title: 'Quand commencez-vous\u00a0?',
    step1Lead: 'Choisissez ce qui correspond à aujourd’hui. Les dates et le rythme restent modifiables à tout moment.',
    entryModeAria: 'Moment de départ',
    entryExamTitle: 'Période d’examens / Blocus',
    entryExamDesc: 'Période de révision courte et concentrée avec des journées complètes (10:00–22:00).',
    entryExamTag: '3 semaines par défaut',
    entrySemTitle: 'Pendant le quadrimestre',
    entrySemDesc: 'Rythme calme les soirs de semaine et le week-end. Les dates d’examen peuvent rester à confirmer.',
    entrySemTag: 'Trimestre complet',
    workspaceLabel: 'Où Kibo doit-il enregistrer votre dossier d’étude\u00a0?',
    workspacePlaceholder: 'Choisir un dossier…',
    pickFolder: 'Choisir un dossier',
    moreOptions: 'Plus d’options (dates, rythme, nom, trajet)',
    appNameLabel: 'Nom de l’app',
    termBadgeLabel: 'Libellé de session',
    termBadgeDefault: 'Printemps 2027',
    startDateLabel: 'Date de début',
    endDateLabel: 'Date de fin',
    rhythmLabel: 'Rythme quotidien',
    presetBlocus: 'Blocus temps plein (10:00 – 22:00)',
    presetEarly: 'Lève-tôt temps plein (08:00 – 19:30)',
    presetSemester: 'En quadrimestre (soirs + week-ends)',
    commuteLabel: 'Trajet aller (min)',
    continueBtn: 'Continuer',
    backBtn: 'Retour',
    step2Title: 'Comment voulez-vous ajouter vos cours\u00a0?',
    step2Lead: 'Toutes les options fonctionnent — vous n’êtes jamais obligé de saisir vos cours à la main.',
    courseModeAria: 'Mode d’ajout des cours',
    courseAgentTitle: 'Laisser mon agent tout configurer',
    courseAgentDesc: 'Évitez les formulaires. Votre agent lit votre syllabus ou vos PDF et crée tous les cours et chapitres.',
    courseAgentTag: '0 champ manuel',
    courseManualTitle: 'Ajouter mes cours maintenant',
    courseManualDesc: 'Saisissez simplement un code et un titre (plus la date d’examen ou TBA). Le reste peut attendre.',
    courseManualTag: 'Formulaire rapide',
    courseNoneTitle: 'Commencer sans agent',
    courseNoneDesc: 'Créez un bureau vide et utilisez Kibo directement — planning, import .ics, notes et flashcards.',
    courseNoneTag: 'Sans agent',
    noteAgentHtml:
      'Votre espace démarre proprement avec un dossier <code>sources/</code> prêt pour vos PDF. À l’écran final, vous obtiendrez un prompt prêt à copier pour votre agent.',
    noteNoneText:
      'Votre espace démarre proprement, prêt à l’emploi sans aucun agent. Importez votre horaire .ics ou ajoutez vos cours à tout moment dans Kibo.',
    yourCourses: 'Vos cours',
    addCourseBtn: 'Ajouter un cours',
    courseRowLabel: 'Cours',
    removeBtn: 'Retirer',
    fieldCode: 'Code',
    fieldCodePlaceholder: 'ex. CS101',
    fieldTitle: 'Titre',
    fieldTitlePlaceholder: 'Nom du cours',
    fieldExamDate: 'Date d’examen',
    examTbaLabel: 'Date d’examen pas encore annoncée (TBA)',
    optionalDetails: 'Détails optionnels (horaire, professeur, salle, format)',
    fieldStartTime: 'Heure de début',
    fieldEndTime: 'Heure de fin',
    fieldProfessor: 'Professeur',
    fieldRoom: 'Salle',
    fieldFormat: 'Format',
    formatWritten: 'Écrit',
    formatOral: 'Oral',
    fieldConditions: 'Conditions',
    fieldConditionsPlaceholder: 'Livre fermé',
    step3Title: 'Choisissez votre agent (ou passez)',
    step3Lead: 'Sélectionnez votre outil pour voir les instructions pas à pas. Kibo fonctionne aussi à 100\u00a0% sans agent.',
    providerGridAria: 'Fournisseur d’agent',
    prepareBtn: 'Préparer mon espace Kibo',
    preparingBtn: 'Préparation de l’espace…',
    detectedLabel: ' (détecté sur cet ordinateur)',
    autoInstallPrefix: 'Installer automatiquement le skill Kibo pour ',
    readyBadge: 'Espace prêt',
    step4Title: 'Tout est prêt',
    openFolderBtn: 'Ouvrir le dossier',
    openCaptureBtn: 'Capturer depuis Moodle / LMS',
    launchAppBtn: 'Lancer Kibo',
    errNoFolder: 'Veuillez d’abord choisir un dossier pour votre espace Kibo.',
    errBadDates: 'Vérifiez vos dates de début et de fin dans «\u00a0Plus d’options\u00a0».',
    errCourseRow: 'Chaque cours nécessite un code et un titre (ou cliquez sur Retirer).',
    errPickFolder: 'Impossible d’ouvrir le sélecteur de dossier.',
    errLaunch: 'Impossible de lancer Kibo.',
    errPrepare: 'Impossible de préparer l’espace.',
    summaryCoursesCreated: 'Cours créés\u00a0: {list}. ',
    summaryCoursesZero: 'Prêt pour vos cours (0 ajouté manuellement). ',
    summarySavedIn: 'Enregistré dans {dir}. ',
    summarySkills: 'Skill installé dans {n} emplacement(s).',
    copyPromptBtn: 'Copier le prompt',
    copiedFeedback: 'Copié\u00a0!',
    providers: [
      {
        id: 'none',
        name: 'Sans agent',
        tag: 'Manuel / .ics',
        desc: 'Utilisez Kibo seul, sans rien installer de plus.',
        skillTarget: null,
        title: 'Utiliser Kibo sans agent',
        steps: [
          'Cliquez sur <strong>Préparer mon espace Kibo</strong> ci-dessous pour créer votre bureau d’étude.',
          'Ouvrez Kibo et importez votre horaire <code>.ics</code> ou ajoutez vos cours à la main.',
          'Profitez aussitôt du planning, des flashcards, du carnet d’erreurs et des notes. Vous pourrez connecter un agent plus tard dans l’onglet <strong>Importer / Agents</strong>.',
        ],
      },
      {
        id: 'claude',
        name: 'Claude Code',
        tag: 'Skill en 1 clic',
        desc: 'Agent de code Anthropic dans votre terminal.',
        skillTarget: 'claude',
        title: 'Configurer Claude Code (3 étapes)',
        steps: [
          'Laissez la case ci-dessous cochée pour que Kibo copie automatiquement <code>SKILL.md</code> dans <code>~/.claude/skills/kibo/</code>.',
          'Ouvrez un terminal dans votre nouveau dossier Kibo et lancez <code>claude</code>.',
          'Collez le prompt prêt à copier affiché à l’écran suivant — Claude Code lit vos PDF dans <code>sources/</code> et remplit Kibo.',
        ],
      },
      {
        id: 'codex',
        name: 'Codex CLI',
        tag: 'Skill en 1 clic',
        desc: 'Agent de code OpenAI dans votre terminal.',
        skillTarget: 'codex',
        title: 'Configurer Codex CLI (3 étapes)',
        steps: [
          'Laissez la case ci-dessous cochée pour que Kibo copie automatiquement <code>SKILL.md</code> dans <code>~/.codex/skills/kibo/</code>.',
          'Ouvrez un terminal dans votre nouveau dossier Kibo et lancez <code>codex</code>.',
          'Collez le prompt prêt à copier affiché à l’écran suivant — Codex lit vos fichiers dans <code>sources/</code> et met à jour <code>workspace-bundle.json</code>.',
        ],
      },
      {
        id: 'agents',
        name: 'Antigravity',
        tag: 'Skill en 1 clic',
        desc: 'Outils Google Antigravity / .agents.',
        skillTarget: 'agents',
        title: 'Configurer Antigravity (3 étapes)',
        steps: [
          'Laissez la case ci-dessous cochée pour que Kibo copie automatiquement <code>SKILL.md</code> dans <code>~/.agents/skills/kibo/</code>.',
          'Ouvrez votre nouveau dossier d’espace Kibo dans Antigravity.',
          'Collez le prompt prêt à copier affiché à l’écran suivant et laissez-le organiser vos cours et chapitres.',
        ],
      },
      {
        id: 'ide',
        name: 'Cursor / Windsurf',
        tag: 'Règles éditeur',
        desc: 'Ajoutez les instructions Kibo dans votre éditeur de code.',
        skillTarget: null,
        title: 'Configurer Cursor / Windsurf / Copilot (3 étapes)',
        steps: [
          'Ouvrez votre nouveau dossier d’espace Kibo dans votre éditeur.',
          'Copiez <code>skills/kibo/SKILL.md</code> dans vos règles d’éditeur (par exemple <code>.cursor/rules/kibo.mdc</code> ou <code>.github/copilot-instructions.md</code>).',
          'Ouvrez le chat de votre agent dans l’éditeur et collez le prompt affiché à l’écran suivant.',
        ],
      },
      {
        id: 'web',
        name: 'Chat web',
        tag: 'Sans terminal',
        desc: 'Claude, ChatGPT ou Gemini dans le navigateur.',
        skillTarget: null,
        title: 'Utiliser un chat web (sans terminal)',
        steps: [
          'Déposez vos PDF dans <code>sources/</code> (ou cliquez sur <strong>Capturer depuis Moodle / LMS</strong> à l’écran suivant pour générer <code>PREPARED-FOR-AI.md</code>).',
          'Dans votre chat web, joignez vos PDF ainsi que <code>skills/kibo/SKILL.md</code> et <code>SCHEMA.md</code> depuis votre dossier.',
          'Collez le prompt affiché à l’écran suivant, puis déposez le fichier <code>.json</code> obtenu dans l’onglet <strong>Importer / Agents</strong> de Kibo.',
        ],
      },
    ],
    readyNoAgentHtml: `
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">1</span><h3>Ouvrir Kibo</h3></div>
        <p>Cliquez sur <strong>Lancer Kibo</strong> ci-dessous. Tout tourne localement sur votre ordinateur, sans compte requis.</p>
      </div>
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">2</span><h3>Importer votre horaire ou ajouter des cours</h3></div>
        <p>Déposez le fichier <code>.ics</code> de votre université dans le Planning, ou ajoutez vos cours et notes directement.</p>
      </div>
      <div class="kibo-card">
        <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">3</span><h3>Connecter un agent plus tard (optionnel)</h3></div>
        <p>Quand vous voudrez transformer des PDF en flashcards et quiz, ouvrez l’onglet <strong>Importer / Agents</strong> dans Kibo.</p>
      </div>
    `,
    readyAgent1Title: 'Rassembler vos supports de cours',
    readyAgent1Body:
      'Déposez vos PDF de cours, exercices et syllabus dans <code>sources/</code>, ou cliquez sur <strong>Capturer depuis Moodle / LMS</strong> ci-dessous pour les télécharger en toute sécurité.',
    readyAgent2Title: 'Lancer {name} avec ce prompt',
    readyAgent2Web: 'Joignez vos PDF + <code>skills/kibo/SKILL.md</code> + <code>SCHEMA.md</code>, puis collez\u00a0:',
    readyAgent2Cli: 'Ouvrez votre dossier de travail dans {name} et collez\u00a0:',
    readyAgentMore: 'Utiliser votre agent par la suite (mises à jour hebdomadaires et synthèse d’examen)',
    readyAgentWeeklyLabel: 'Chaque semaine\u00a0:',
    readyAgentWeeklyIntro: 'ajoutez vos nouveaux PDF dans <code>sources/</code> et demandez\u00a0:',
    readyAgentSynthLabel: 'Avant l’examen\u00a0:',
    readyAgentSynth:
      'Exportez un pack de synthèse en 1 fichier depuis Kibo (Cours Pack de synthèse agent) et joignez-le ici pour obtenir une fiche de révision ciblée sur vos erreurs ouvertes.',
    readyAgent3Title: 'Lancer Kibo',
    readyAgent3Body: 'Aucune compilation nécessaire\u00a0: Kibo recharge directement depuis <code>workspace-bundle.json</code>.',
    weeklyPrompt:
      'Utilise le skill kibo (skills/kibo/SKILL.md) pour ajouter les nouveaux fichiers de la semaine depuis sources/ sans renommer aucun identifiant de chapitre ou de question existant.',
    starterModeSemester: 'pendant le quadrimestre (rythme hebdomadaire, examens éventuellement à confirmer)',
    starterModeExam: 'pour une période de révision d’examens (blocus)',
    starterCoursesSome:
      'Mes cours initiaux sont déjà créés\u00a0: {list}. Garde les identifiants existants stables et remplis chaque cours depuis sources/<course>/',
    starterCoursesNone:
      'Aucun cours n’est encore configuré. Lis mon syllabus/mes PDF dans sources/ et génère d’abord le term-bundle complet (cours, examens, planning), puis rédige un chapitre à la fois',
    starterPrompt:
      'Utilise le skill kibo (skills/kibo/SKILL.md) et SCHEMA.md dans cet espace.\nJ’utilise Kibo {mode}.\n{courses}.\nÉcris le fichier workspace-bundle.json mis à jour (aucune compilation requise).',
  },
};

const state = {
  lang: detectLang(),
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

function t() {
  return I18N[state.lang];
}

function fmt(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
}

function applyLang(lang, persist = true) {
  state.lang = lang === 'fr' ? 'fr' : 'en';
  document.documentElement.lang = state.lang;
  document.title = t().pageTitle;
  if (persist) {
    try {
      localStorage.setItem(LANG_KEY, state.lang);
    } catch {
      // ignore storage errors
    }
  }
  document.querySelectorAll('[data-set-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-set-lang') === state.lang));
  });
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key in t()) el.textContent = t()[key];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key in t()) el.setAttribute('placeholder', t()[key]);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (key in t()) el.setAttribute('aria-label', t()[key]);
  });
  updateCourseModeNote();
  updateCourseRowLabels();
  renderProviders();
  if (state.lastCreatedDir !== null) {
    updateResultSummary();
    renderReadyGuide();
  }
}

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
  box.querySelector('span').textContent = msg;
  box.hidden = !msg;
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-cq-theme', theme);
  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-set-theme') === theme));
  });
}

// The steps stay out of the way until the student answers.
function askToKeep(status) {
  const panel = document.getElementById('keep-save');
  const steps = document.querySelector('.kibo-steps');
  const first = document.querySelector('.step-panel[data-step="1"]');
  document.getElementById('keep-save-path').textContent = status.workspacePath;
  panel.hidden = false;
  steps.hidden = true;
  first.hidden = true;

  document.getElementById('keep-save-btn').addEventListener('click', async () => {
    try {
      await window.atelierInstaller.keepSave();
    } catch (err) {
      const box = document.getElementById('error-keep');
      box.querySelector('span').textContent = err && err.message ? err.message : t().errLaunch;
      box.hidden = false;
    }
  });
  document.getElementById('start-over-btn').addEventListener('click', () => {
    document.getElementById('workspaceDir').value = status.freshWorkspaceDir;
    panel.hidden = true;
    steps.hidden = false;
    goToStep(1);
  });
}

function goToStep(step) {
  state.step = step;
  document.querySelectorAll('.step-panel').forEach((panel) => {
    panel.hidden = Number(panel.getAttribute('data-step')) !== step;
  });
  document.querySelectorAll('[data-step-indicator]').forEach((pill) => {
    const n = Number(pill.getAttribute('data-step-indicator'));
    pill.setAttribute('data-state', n === step ? 'current' : n < step ? 'done' : 'upcoming');
    if (n === step) pill.setAttribute('aria-current', 'step');
    else pill.removeAttribute('aria-current');
    const icon = n < step ? 'mastered' : n === step ? 'progress' : 'todo';
    pill.querySelector('use').setAttribute('href', `#kibo-st-${icon}`);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyEntryMode(mode) {
  state.entryMode = mode;
  document.getElementById('exam-mode').hidden = mode !== 'exam';
  document.querySelectorAll('[data-entry-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-entry-mode') === mode));
  });
  if (mode === 'semester') {
    schedulePresetSelect.value = 'semester';
    periodStartInput.value = isoDateOffset(0);
    periodEndInput.value = isoDateOffset(90);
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

function updateCourseModeNote() {
  if (state.courseMode === 'agent') {
    courseModeNote.hidden = false;
    courseModeNote.innerHTML = t().noteAgentHtml;
  } else if (state.courseMode === 'none') {
    courseModeNote.hidden = false;
    courseModeNote.textContent = t().noteNoneText;
  } else {
    courseModeNote.hidden = true;
  }
}

function applyCourseMode(mode) {
  state.courseMode = mode;
  document.querySelectorAll('[data-course-mode]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-course-mode') === mode));
  });
  manualCoursesWrap.hidden = mode !== 'manual';
  updateCourseModeNote();
  if (mode === 'agent') {
    if (state.providerId === 'none') {
      state.providerId = 'claude';
      renderProviders();
    }
  } else if (mode === 'none') {
    state.providerId = 'none';
    renderProviders();
  } else {
    if (coursesList.children.length === 0) {
      createCourseRow({ code: '', title: '', professor: '', examTba: state.entryMode === 'semester' });
    }
  }
}

function makeInput(labelKey, name, value, type, placeholderKey = '') {
  const label = document.createElement('label');
  label.className = 'kibo-field';
  const span = document.createElement('span');
  span.setAttribute('data-i18n', labelKey);
  span.textContent = t()[labelKey];
  const input = document.createElement('input');
  input.className = 'kibo-input';
  input.type = type;
  input.name = name;
  input.value = value;
  if (placeholderKey) {
    if (placeholderKey in t()) {
      input.setAttribute('data-i18n-placeholder', placeholderKey);
      input.placeholder = t()[placeholderKey];
    } else {
      input.placeholder = placeholderKey;
    }
  }
  label.append(span, input);
  return label;
}

function makeSelect(labelKey, name, options, selected) {
  const label = document.createElement('label');
  label.className = 'kibo-field';
  const span = document.createElement('span');
  span.setAttribute('data-i18n', labelKey);
  span.textContent = t()[labelKey];
  const select = document.createElement('select');
  select.className = 'kibo-input';
  select.name = name;
  for (const [optVal, optKey] of options) {
    const opt = document.createElement('option');
    opt.value = optVal;
    opt.setAttribute('data-i18n', optKey);
    opt.textContent = t()[optKey];
    if (optVal === selected) opt.selected = true;
    select.appendChild(opt);
  }
  label.append(span, select);
  return label;
}

function updateCourseRowLabels() {
  coursesList.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key in t()) el.textContent = t()[key];
  });
  coursesList.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (key in t()) el.setAttribute('placeholder', t()[key]);
  });
}

function createCourseRow(defaults = {}) {
  const wrapper = document.createElement('div');
  wrapper.className = 'course-item kibo-card';

  const head = document.createElement('div');
  head.className = 'kb-row kb-split';
  const titleSpan = document.createElement('strong');
  titleSpan.setAttribute('data-i18n', 'courseRowLabel');
  titleSpan.textContent = t().courseRowLabel;
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'kibo-btn kibo-btn-danger';
  removeBtn.setAttribute('data-i18n', 'removeBtn');
  removeBtn.textContent = t().removeBtn;
  removeBtn.addEventListener('click', () => wrapper.remove());
  head.append(titleSpan, removeBtn);

  const gridMain = document.createElement('div');
  gridMain.className = 'wz-grid-3';
  gridMain.append(
    makeInput('fieldCode', 'code', defaults.code || '', 'text', 'fieldCodePlaceholder'),
    makeInput('fieldTitle', 'title', defaults.title || '', 'text', 'fieldTitlePlaceholder'),
    makeInput('fieldExamDate', 'examDate', defaults.examDate || isoDateOffset(21), 'date')
  );

  const tbaWrap = document.createElement('label');
  tbaWrap.className = 'kibo-checkbox';
  const tbaCb = document.createElement('input');
  tbaCb.type = 'checkbox';
  tbaCb.name = 'examTba';
  tbaCb.checked = Boolean(defaults.examTba);
  const tbaText = document.createElement('span');
  tbaText.setAttribute('data-i18n', 'examTbaLabel');
  tbaText.textContent = t().examTbaLabel;
  tbaWrap.append(tbaCb, tbaText);

  const details = document.createElement('details');
  details.className = 'kibo-disclosure';
  const summary = document.createElement('summary');
  summary.setAttribute('data-i18n', 'optionalDetails');
  summary.textContent = t().optionalDetails;
  const detailGrid1 = document.createElement('div');
  detailGrid1.className = 'wz-grid-3';
  detailGrid1.append(
    makeInput('fieldStartTime', 'timeStart', defaults.timeStart || '09:00', 'time'),
    makeInput('fieldEndTime', 'timeEnd', defaults.timeEnd || '12:00', 'time'),
    makeInput('fieldProfessor', 'professor', defaults.professor || '', 'text', 'Prof. TBA')
  );
  const detailGrid2 = document.createElement('div');
  detailGrid2.className = 'wz-grid-3';
  detailGrid2.append(
    makeInput('fieldRoom', 'room', defaults.room || '', 'text', 'TBA'),
    makeSelect(
      'fieldFormat',
      'format',
      [
        ['Written', 'formatWritten'],
        ['Oral', 'formatOral'],
      ],
      defaults.format || 'Written'
    ),
    makeInput('fieldConditions', 'conditions', defaults.conditions || '', 'text', 'fieldConditionsPlaceholder')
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
  const providers = t().providers;
  providerGrid.innerHTML = '';
  for (const p of providers) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kibo-choice';
    btn.setAttribute('aria-pressed', String(state.providerId === p.id));
    btn.innerHTML = `
      <strong>${p.name}</strong>
      <span class="wz-choice-desc">${p.desc}</span>
      <span class="kb-caption">${p.tag}</span>
    `;
    btn.addEventListener('click', () => {
      state.providerId = p.id;
      state.autoInstallSkill = Boolean(p.skillTarget);
      renderProviders();
    });
    providerGrid.appendChild(btn);
  }

  const active = providers.find((p) => p.id === state.providerId) || providers[0];
  const stepsHtml = active.steps.map((s) => `<li>${s}</li>`).join('');
  const skillMeta = active.skillTarget
    ? state.skillOptions.find((o) => o.id === active.skillTarget)
    : null;
  const detectedLabel = skillMeta && skillMeta.exists ? t().detectedLabel : '';

  const installBoxHtml = active.skillTarget
    ? `
      <label class="kibo-checkbox">
        <input id="auto-install-skill" type="checkbox" ${state.autoInstallSkill ? 'checked' : ''} />
        <span>${t().autoInstallPrefix}<strong>${active.name}</strong>${detectedLabel}</span>
      </label>
    `
    : '';

  providerGuide.innerHTML = `
    <h2 class="kb-heading">${active.title}</h2>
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
  const modeLabel = state.entryMode === 'semester' ? t().starterModeSemester : t().starterModeExam;
  const courseClause =
    state.lastCoursesCreated.length > 0
      ? fmt(t().starterCoursesSome, { list: state.lastCoursesCreated.join(', ') })
      : t().starterCoursesNone;
  return fmt(t().starterPrompt, { mode: modeLabel, courses: courseClause });
}

function updateResultSummary() {
  const coursesText = state.lastCoursesCreated.length
    ? fmt(t().summaryCoursesCreated, { list: state.lastCoursesCreated.join(', ') })
    : t().summaryCoursesZero;
  const skillText = state.lastInstalledSkills.length
    ? fmt(t().summarySkills, { n: state.lastInstalledSkills.length })
    : '';
  resultSummary.textContent = `${coursesText}${fmt(t().summarySavedIn, { dir: state.lastCreatedDir })}${skillText}`.trim();
}

function renderReadyGuide() {
  const usingAgent = state.providerId !== 'none';
  if (!usingAgent) {
    readyGuide.innerHTML = t().readyNoAgentHtml;
    return;
  }

  const providers = t().providers;
  const provider = providers.find((p) => p.id === state.providerId) || providers[1];
  const prompt = buildStarterPrompt();

  readyGuide.innerHTML = `
    <div class="kibo-card">
      <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">1</span><h3>${t().readyAgent1Title}</h3></div>
      <p>${t().readyAgent1Body}</p>
    </div>
    <div class="kibo-card">
      <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">2</span><h3>${fmt(t().readyAgent2Title, { name: provider.name })}</h3></div>
      <p>${provider.id === 'web' ? t().readyAgent2Web : fmt(t().readyAgent2Cli, { name: provider.name })}</p>
      <pre class="kibo-code wz-prompt" id="starter-prompt-box"></pre>
      <div class="kb-row">
        <button type="button" class="kibo-btn" id="copy-starter-prompt">${t().copyPromptBtn}</button>
        <span id="copy-feedback" class="kibo-chip kibo-chip-ok" role="status" hidden><svg class="kibo-chip-icon" aria-hidden="true"><use href="#kibo-st-mastered" /></svg>${t().copiedFeedback}</span>
      </div>
      <details class="kibo-disclosure">
        <summary>${t().readyAgentMore}</summary>
        <p><strong>${t().readyAgentWeeklyLabel}</strong> ${t().readyAgentWeeklyIntro} <code>${t().weeklyPrompt}</code></p>
        <p><strong>${t().readyAgentSynthLabel}</strong> ${t().readyAgentSynth}</p>
      </details>
    </div>
    <div class="kibo-card">
      <div class="kb-row"><span class="kibo-chip kibo-chip-info kb-num">3</span><h3>${t().readyAgent3Title}</h3></div>
      <p>${t().readyAgent3Body}</p>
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
      throw new Error(t().errCourseRow);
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
  document.querySelectorAll('[data-set-lang]').forEach((btn) => {
    btn.addEventListener('click', () => applyLang(btn.getAttribute('data-set-lang')));
  });
  document.querySelectorAll('[data-entry-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyEntryMode(btn.getAttribute('data-entry-mode')));
  });
  document.querySelectorAll('[data-course-mode]').forEach((btn) => {
    btn.addEventListener('click', () => applyCourseMode(btn.getAttribute('data-course-mode')));
  });

  document.getElementById('open-exam-btn').addEventListener('click', () => window.atelierInstaller.openExam());

  addCourseBtn.addEventListener('click', () => {
    createCourseRow({ code: '', title: '', professor: '', examTba: state.entryMode === 'semester' });
  });

  document.getElementById('next-to-2').addEventListener('click', () => {
    showError(1, '');
    if (!workspaceInput.value.trim()) {
      showError(1, t().errNoFolder);
      return;
    }
    if (!periodStartInput.value || !periodEndInput.value || periodStartInput.value > periodEndInput.value) {
      showError(1, t().errBadDates);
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
      showError(1, err && err.message ? err.message : t().errPickFolder);
    }
  });

  launchExistingBtn.addEventListener('click', async () => {
    try {
      await window.atelierInstaller.launchApp();
    } catch (err) {
      showError(state.step, err && err.message ? err.message : t().errLaunch);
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

    const providers = t().providers;
    const activeProvider = providers.find((p) => p.id === state.providerId) || providers[0];
    const skillTargets =
      activeProvider.skillTarget && state.autoInstallSkill ? [activeProvider.skillTarget] : [];

    const payload = {
      workspaceDir: workspaceInput.value.trim(),
      appName: appNameInput.value.trim() || 'Kibo',
      termBadge: termBadgeInput.value.trim() || t().termBadgeDefault,
      periodStart: periodStartInput.value.trim(),
      periodEnd: periodEndInput.value.trim(),
      schedulePreset: schedulePresetSelect.value,
      entryMode: state.entryMode,
      theme: state.theme,
      lang: state.lang,
      commuteMin: Number(commuteMinInput.value || 0),
      courses,
      skillTargets,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = t().preparingBtn;
    try {
      const res = await window.atelierInstaller.prepareWorkspace(payload);
      state.lastCreatedDir = res.workspaceDir;
      state.lastCoursesCreated = res.coursesCreated || [];
      state.lastInstalledSkills = res.installedSkills || [];

      updateResultSummary();
      renderReadyGuide();
      goToStep(4);
    } catch (err) {
      showError(3, err && err.message ? err.message : t().errPrepare);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = t().prepareBtn;
    }
  });

  applyLang(state.lang, false);

  try {
    const status = await window.atelierInstaller.getStatus();
    state.skillOptions = status.skillOptions || [];
    if (status.theme) applyTheme(status.theme);
    if (status.askToKeep) {
      applyLang(status.lang, false);
      askToKeep(status);
    } else if (status.workspacePath) {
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

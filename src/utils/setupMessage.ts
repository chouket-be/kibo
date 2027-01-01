const example = (fr: boolean) =>
  JSON.stringify(
    {
      kind: 'term-bundle',
      courses: [
        {
          id: 'algo', code: 'ALGO', title: fr ? 'Nom du cours' : 'Course name', shortTitle: '', professor: 'TBA',
          colorVar: 'var(--course-1)', softColorVar: 'var(--course-1-soft)',
          exam: {
            dateIso: 'TBA', dateLabel: 'TBA', timeLabel: 'TBA', durationLabel: 'TBA', format: 'Written', room: 'TBA', conditions: 'TBA', weightSummary: 'TBA',
          },
          professorAdviceMarkdown: '',
          plannedChapters: [
            { id: 'ch01', num: 1, title: fr ? 'Titre du chapitre' : 'Chapter title', sourceLabel: fr ? 'Syllabus, chapitre 1' : 'Syllabus, chapter 1', description: fr ? 'Une phrase sur le contenu' : 'One sentence about it' },
          ],
          chapters: [],
        },
      ],
    },
    null,
    2
  );

/** What the student sends to their own assistant. Nothing about places, times or activities. */
export function setupMessage(names: string[], period: { start: string; end: string }, blockMin: number, lang: 'en' | 'fr'): string {
  const fr = lang === 'fr';
  const list = names.map((name) => `- ${name}`).join('\n');
  return (
    fr
      ? [
          'Tu m’aides à préparer mes cours dans Tiwi, mon application d’étude.',
          [`Mon trimestre : du ${period.start} au ${period.end}, examens compris.`, `Je me concentre environ ${blockMin} min d’affilée : garde des chapitres de taille raisonnable.`],
          `Mes cours :\n${list}`,
          [
            'Ce que je te demande :',
            '1. Lis les syllabus que je joins. S’il en manque un, demande-le-moi, ou garde le cours avec les chapitres que tu connais avec certitude.',
            '2. Pour chaque cours, donne la liste de ses chapitres dans l’ordre du syllabus. Reprends le nom du cours tel que je l’ai écrit. N’invente rien.',
            '3. Réponds uniquement avec du JSON, au format ci-dessous. Garde "chapters" vide : nous écrirons le contenu ensuite, un chapitre à la fois.',
          ],
          [
            'Règles : "id" en minuscules, chiffres et tirets, différent pour chaque cours ; "TBA" pour ce que tu ne sais pas ;',
            'date d’examen "AAAA-MM-JJTHH:MM:00" dans "dateIso" ; "format" vaut "Written" ou "Oral". N’ajoute ni horaire ni dates de trimestre.',
          ],
          example(true),
        ]
      : [
          'Help me prepare my courses in Tiwi, my study app.',
          [`My term: from ${period.start} to ${period.end}, exams included.`, `I can focus for about ${blockMin} min at a time: keep chapters to a reasonable size.`],
          `My courses:\n${list}`,
          [
            'What I need from you:',
            '1. Read the syllabuses I attach. If one is missing, ask me for it, or keep the course with the chapters you are certain about.',
            '2. For each course, list its chapters in the order of the syllabus. Keep the course name as I wrote it. Invent nothing.',
            '3. Answer only with JSON, in the format below. Leave "chapters" empty: we will write the content later, one chapter at a time.',
          ],
          [
            'Rules: "id" in lowercase letters, digits and hyphens, different for each course; "TBA" for what you do not know;',
            'exam date as "YYYY-MM-DDTHH:MM:00" in "dateIso"; "format" is "Written" or "Oral". Add no timetable and no term dates.',
          ],
          example(false),
        ]
  )
    .map((part) => (Array.isArray(part) ? part.join('\n') : part))
    .join('\n\n');
}

/** Sent back to the assistant when its answer cannot be read. */
export const repairMessage = (errors: string[], lang: 'en' | 'fr'): string =>
  (lang === 'fr'
    ? 'Tiwi ne peut pas lire ta réponse. Corrige ceci et renvoie tout le JSON, sans rien d’autre :'
    : 'Tiwi cannot read your answer. Fix this and send the whole JSON again, with nothing else:') +
  `\n${errors.slice(0, 20).map((e) => `- ${e}`).join('\n')}`;

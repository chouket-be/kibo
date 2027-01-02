import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../src/i18n/en';
import { fr } from '../src/i18n/fr';
import { readWorkspace, SAMPLE, serializeCatalog } from '../src/store/catalog';
import { DEFAULT_STATE } from '../src/store/state';
import { chapterMessage, markMessage, readMark, talkMessage } from '../src/utils/assistantMessages';
import { extractJsonPayload, validateAssistantImport } from '../src/utils/importValidation';
import { withDocuments } from '../src/utils/pdfText';
import { repairMessage, setupMessage } from '../src/utils/setupMessage';
import { buildCourseSynthesisMarkdown } from '../src/utils/synthesisExport';

const course = SAMPLE.courses[0];
const chapter = course.chapters[0];
const requestError = /Tiwi.*(request|example).*assistant/i;
const checkImport = (raw: string) => {
  const result = validateAssistantImport(raw);
  assert.equal(result.ok, false, 'A request or its example must not be imported');
  if (!result.ok) assert.match(result.errors.join(' '), requestError);
};
const checkMark = (raw: string) => {
  const result = readMark(raw);
  assert.ok('error' in result, 'A request or its example must not be recorded as a mark');
  assert.match(result.error, requestError);
};
// Isolate the JSON block from the prompt, not from Tiwi's parser under test.
const exampleOf = (request: string) => /(?:^|\n)(\{\n[\s\S]*?\n\})(?:\n|$)/.exec(request)![1];
const fence = (text: string) => `Here you go:\n\`\`\`json\n${text}\n\`\`\``;

for (const [lang, { importView: prompts }] of [['en', en], ['fr', fr]] as const) {
  const setup = setupMessage([course.title], SAMPLE.term.period, 60, lang);
  const write = chapterMessage(prompts.promptChapter, prompts.noneYet, course, chapter, lang);
  const mark = markMessage({ statement: '2 + 2?', solution: '4' }, '4', lang);

  for (const [name, request] of [['setup', setup], ['skeleton', prompts.promptSkeleton], ['timetable', prompts.promptSchedule], ['chapter', write]]) {
    test(`${lang}: ${name} request cannot be read as an answer`, () => checkImport(request));
    test(`${lang}: copying just the ${name} example is refused`, () => {
      const example = JSON.stringify(JSON.parse(exampleOf(request)));
      checkImport(fence(example));
    });
  }
  test(`${lang}: an unfilled chapter template is refused`, () => checkImport(fence(exampleOf(prompts.promptChapter))));
  test(`${lang}: a setup answer with real title but a template chapter is refused`, () => {
    const example = JSON.parse(exampleOf(setup));
    example.courses[0].title = course.title;
    checkImport(JSON.stringify(example));
  });
  test(`${lang}: copying the setup request with attached text is refused`, () => {
    checkImport(withDocuments(setup, [{ name: 'Syllabus.pdf', text: 'Here is my syllabus.' }], lang));
  });
  test(`${lang}: a rewritten chapter with the template exercise is refused`, () => {
    const example = JSON.parse(exampleOf(write));
    checkImport(JSON.stringify({
      ...example, chapter: { ...chapter, exercises: [...chapter.exercises, ...example.chapter.exercises] },
    }));
  });
  test(`${lang}: the marking request and its example cannot be recorded as a mark`, () => {
    checkMark(mark);
    checkMark(fence(extractJsonPayload(mark)));
  });
  test(`${lang}: repair and conversation requests are not answers`, () => {
    const answer = JSON.stringify({ score: 9, mistake: 'none', feedback: 'Correct.' });
    for (const repair of [repairMessage([answer], lang), `${prompts.errPromptPrefix}${answer}`]) {
      checkMark(repair);
      checkImport(repair);
    }
    for (const kind of ['ask', 'oral'] as const) checkMark(talkMessage(chapter, kind, lang));
  });
}

test('a copied synthesis pack is not an answer', () => {
  checkImport(buildCourseSynthesisMarkdown(course, DEFAULT_STATE, 0));
});

test('a locally saved course title is not treated as an assistant example', () => {
  const localCourse = { ...course, title: 'Course name' };
  const saved = readWorkspace(serializeCatalog({ term: SAMPLE.term, courses: [localCourse] }));
  assert.equal(saved.catalog?.courses[0].title, localCourse.title);
});

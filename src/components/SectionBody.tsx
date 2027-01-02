import { getSimulator } from '../simulators/registry';
import { useI18n } from '../i18n';
import type { Chapter } from '../types/course';
import { HighlightArea } from './Highlights';
import { RichContent, RichInline } from './RichContent';
import type { ComponentProps } from 'react';

/** The text of one section, as the chapter and a study session show it. */
export function SectionBody({ chapter, section, markdown, figures, simHref }: {
  chapter: Chapter;
  section: Chapter['sections'][number];
  /** The section rewritten the way the student asked. */
  markdown?: string;
  figures: ComponentProps<typeof RichContent>['figures'];
  simHref: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <HighlightArea courseId={chapter.courseId} chapterId={chapter.id} sectionId={section.id}>
        <RichContent className="kb-lesson-text" markdown={markdown ?? section.markdown} figures={figures} simHref={simHref} breaks={chapter.handWritten} />

        {section.keyPoints && section.keyPoints.length > 0 && (
          <details className="tiwi-takeaway kb-takeaway" open>
            <summary>{t.chapter.keyTakeaways}</summary>
            <ul>
              {section.keyPoints.map((kp, i) => (
                <li key={i}><RichInline text={kp} /></li>
              ))}
            </ul>
          </details>
        )}
      </HighlightArea>

      {section.simulatorIds?.map((id) => <div key={id}>{getSimulator(id)?.render()}</div>)}
    </>
  );
}

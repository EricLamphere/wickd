import ReactMarkdown, { type Components } from 'react-markdown';
import { DataTable } from '../../../../components/DataTable';
import { answerSegments } from './answerTables';

interface AnswerTextProps {
  text: string;
  /** rows of the queries run in this chat: a table repeating them isn't shown twice */
  results?: unknown[][][];
  streaming?: boolean;
  components?: Components;
}

const NO_RESULTS: unknown[][][] = [];

/** Wicky's answer: Markdown, with any table in the shared table widget (outside `prose-readme`, whose table styles would apply to it). */
export function AnswerText({ text, results = NO_RESULTS, streaming = false, components }: AnswerTextProps) {
  const segments = answerSegments(text, results, streaming);
  if (segments.length === 0 && !streaming) return <p>See the results above.</p>;
  return (
    <>
      {segments.map((s, i) => (s.kind === 'markdown'
        ? <div key={i} className="prose-readme"><ReactMarkdown components={components}>{s.text}</ReactMarkdown></div>
        : (
          <div key={i} className="max-h-64 my-2 overflow-auto rounded border border-gray-800">
            <DataTable columns={s.columns.map((key) => ({ key }))} rows={s.rows} exportName="wicky-answer" />
          </div>
        )))}
    </>
  );
}

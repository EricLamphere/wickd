/**
 * Thin bars in the gutter (between line numbers and code) of the SQL Workspace:
 * - gray on the query Run would execute (the selection's lines, else the
 *   `;`-separated statement under the cursor), following the cursor;
 * - blue / green / red on the query last run, while it runs and once it
 *   succeeded or failed. It stays on that query (tracking edits above it) and
 *   wins over the gray bar; editing inside the query clears a green/red bar.
 */
import type * as MonacoEditor from 'monaco-editor';
import { statementRangeAtOffset } from '../lib/sqlStatements';

export type RunStatus = 'running' | 'success' | 'error';

/** Inclusive 1-based line range. */
export type LineSpan = [number, number];

/** The last run's status and the lines of the query it ran. */
export interface RunSpan {
  status: RunStatus;
  lines: LineSpan;
}

export interface IndicatorTarget {
  start: number;
  end: number;
  text: string;
}

/** What Run would execute: the selection when there is one, else the statement at the cursor. */
export function indicatorTarget(
  sql: string,
  selStart: number,
  selEnd: number,
  cursor: number,
): IndicatorTarget | null {
  if (selEnd > selStart) {
    const text = sql.slice(selStart, selEnd);
    return text.trim() ? { start: selStart, end: selEnd, text } : null;
  }
  return statementRangeAtOffset(sql, cursor);
}

/** The cursor bar's lines minus the lines the status bar already covers. */
export function graySpans(cursor: LineSpan, status: LineSpan | null): LineSpan[] {
  if (!status || status[1] < cursor[0] || status[0] > cursor[1]) return [cursor];
  const spans: LineSpan[] = [];
  if (cursor[0] < status[0]) spans.push([cursor[0], status[0] - 1]);
  if (cursor[1] > status[1]) spans.push([status[1] + 1, cursor[1]]);
  return spans;
}

/** One edit: the line it starts on and how many line breaks it inserted. */
export interface EditLines {
  startLine: number;
  insertedBreaks: number;
}

/** True when any edit lands on (or spans into) the given lines. */
export function editsTouch(edits: EditLines[], span: LineSpan): boolean {
  return edits.some(({ startLine, insertedBreaks }) =>
    startLine <= span[1] && startLine + insertedBreaks >= span[0]);
}

export const BAR_CLASS = 'wk-stmt-bar';

export interface StatementIndicator {
  /** Marks the query Run is about to execute (the current target) as running. */
  startRun(): void;
  finishRun(status: Exclude<RunStatus, 'running'>): void;
  dispose(): void;
}

interface Options {
  /** A run to show on mount (e.g. after switching back from Compiled SQL). */
  initial: RunSpan | null;
  /** Called whenever the run's status or lines change (null = cleared). */
  onRunChange: (run: RunSpan | null) => void;
}

type Model = MonacoEditor.editor.ITextModel;

function lineSpanOf(model: Model, target: IndicatorTarget): LineSpan {
  const startLine = model.getPositionAt(target.start).lineNumber;
  // A selection ending at column 1 doesn't include that line
  const endPos = model.getPositionAt(target.end);
  const endLine = endPos.column === 1 && endPos.lineNumber > startLine ? endPos.lineNumber - 1 : endPos.lineNumber;
  return [startLine, endLine];
}

function currentTarget(editor: MonacoEditor.editor.IStandaloneCodeEditor): LineSpan | null {
  const model = editor.getModel();
  const sel = editor.getSelection();
  if (!model || !sel) return null;
  const target = indicatorTarget(
    model.getValue(),
    model.getOffsetAt(sel.getStartPosition()),
    model.getOffsetAt(sel.getEndPosition()),
    model.getOffsetAt(sel.getPosition()),
  );
  return target ? lineSpanOf(model, target) : null;
}

function barDecoration(model: Model, lines: LineSpan, className: string): MonacoEditor.editor.IModelDeltaDecoration {
  // Spans to the end of the last line so edit tracking keeps exactly these lines
  return {
    range: { startLineNumber: lines[0], startColumn: 1, endLineNumber: lines[1], endColumn: model.getLineMaxColumn(lines[1]) },
    options: { isWholeLine: true, linesDecorationsClassName: className },
  };
}

export function attachStatementIndicator(
  editor: MonacoEditor.editor.IStandaloneCodeEditor,
  { initial, onRunChange }: Options,
): StatementIndicator {
  const cursorBar = editor.createDecorationsCollection([]);
  // Monaco moves this decoration with edits, so the status bar tracks its query
  const statusBar = editor.createDecorationsCollection([]);
  let status: RunStatus | null = null;

  function statusLines(): LineSpan | null {
    const range = status ? statusBar.getRange(0) : null;
    return range ? [range.startLineNumber, range.endLineNumber] : null;
  }

  function setStatus(next: RunStatus | null, lines: LineSpan | null): void {
    const model = editor.getModel();
    status = next && lines && model ? next : null;
    statusBar.set(status && lines && model ? [barDecoration(model, lines, `${BAR_CLASS} ${BAR_CLASS}-${status}`)] : []);
    const tracked = statusLines();
    onRunChange(status && tracked ? { status, lines: tracked } : null);
  }

  function renderCursorBar(): void {
    const model = editor.getModel();
    const target = currentTarget(editor);
    cursorBar.set(model && target ? graySpans(target, statusLines()).map((s) => barDecoration(model, s, BAR_CLASS)) : []);
  }

  function onContentChange(e: MonacoEditor.editor.IModelContentChangedEvent): void {
    const lines = statusLines();
    if (lines && status !== 'running') {
      const edits = e.changes.map((c) => ({
        startLine: c.range.startLineNumber,
        insertedBreaks: c.text.split('\n').length - 1,
      }));
      if (editsTouch(edits, lines)) setStatus(null, null);
      else onRunChange({ status: status as RunStatus, lines });
    }
    renderCursorBar();
  }

  const subs = [
    editor.onDidChangeCursorSelection(renderCursorBar),
    editor.onDidChangeModelContent(onContentChange),
  ];
  if (initial) setStatus(initial.status, initial.lines);
  renderCursorBar();

  return {
    startRun() {
      setStatus('running', currentTarget(editor));
      renderCursorBar();
    },
    finishRun(result) {
      setStatus(result, statusLines());
      renderCursorBar();
    },
    dispose() {
      subs.forEach((s) => s.dispose());
      // A disposed editor (file switch) has no model and no decorations left to clear
      if (editor.getModel()) {
        cursorBar.clear();
        statusBar.clear();
      }
    },
  };
}

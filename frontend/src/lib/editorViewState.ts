import type * as MonacoEditor from 'monaco-editor';
import { readStored, writeStored } from './stickyTab';

type CodeEditor = MonacoEditor.editor.IStandaloneCodeEditor;
type ViewState = MonacoEditor.editor.ICodeEditorViewState;

/** Where a file's scroll position and cursor are remembered for the session, per page and project. */
export function editorViewKey(page: 'files' | 'workspace', projectId: number, path: string): string {
  return `editor-view:${page}:${projectId}:${path}`;
}

export function parseViewState(raw: string | null): ViewState | null {
  if (!raw) return null;
  try {
    const state = JSON.parse(raw) as Partial<ViewState> | null;
    return state?.viewState && Array.isArray(state.cursorState) ? (state as ViewState) : null;
  } catch {
    return null;
  }
}

/**
 * Call on mount: puts the editor back where this file was left, then keeps its position
 * remembered. `restore: false` when something else decides where it opens (a deep link).
 * The listeners go away with the editor.
 */
export function rememberEditorView(editor: CodeEditor, key: string, { restore = true } = {}): void {
  const saved = restore ? parseViewState(readStored(key)) : null;
  if (saved) editor.restoreViewState(saved);

  const save = () => {
    // null while the editor is being torn down: keep the last real position
    const state = editor.getModel() ? editor.saveViewState() : null;
    if (state) writeStored(key, JSON.stringify(state));
  };
  editor.onDidScrollChange(save);
  editor.onDidChangeCursorPosition(save);
}

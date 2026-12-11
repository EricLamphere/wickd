import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editorViewKey, parseViewState, rememberEditorView } from './editorViewState';

const state = (scrollTop: number) => ({ cursorState: [], viewState: { scrollTop }, contributionsState: {} });

function fakeEditor() {
  let current = state(0);
  let model: object | null = {};
  const listeners: (() => void)[] = [];
  return {
    getModel: () => model,
    saveViewState: () => current,
    restoreViewState: vi.fn(),
    onDidScrollChange: (fn: () => void) => { listeners.push(fn); },
    onDidChangeCursorPosition: (fn: () => void) => { listeners.push(fn); },
    scrollTo(top: number) { current = state(top); listeners.forEach((fn) => fn()); },
    tearDown() { model = null; current = state(0); listeners.forEach((fn) => fn()); },
  };
}
type Fake = ReturnType<typeof fakeEditor>;
const remember = (e: Fake, key: string, options?: { restore?: boolean }) =>
  rememberEditorView(e as unknown as Parameters<typeof rememberEditorView>[0], key, options);

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  });
});

describe('rememberEditorView', () => {
  const key = editorViewKey('files', 1, 'models/a.sql');

  it('reopens a file where it was left', () => {
    const first = fakeEditor();
    remember(first, key);
    expect(first.restoreViewState).not.toHaveBeenCalled();
    first.scrollTo(840);
    first.tearDown(); // unmounting must not overwrite the position with 0

    const second = fakeEditor();
    remember(second, key);
    expect(second.restoreViewState).toHaveBeenCalledWith(state(840));
  });

  it('keeps files, projects and pages apart', () => {
    const first = fakeEditor();
    remember(first, key);
    first.scrollTo(840);
    for (const other of [
      editorViewKey('files', 1, 'models/b.sql'),
      editorViewKey('files', 2, 'models/a.sql'),
      editorViewKey('workspace', 1, 'models/a.sql'),
    ]) {
      const e = fakeEditor();
      remember(e, other);
      expect(e.restoreViewState).not.toHaveBeenCalled();
    }
  });

  it('leaves a deep link in charge, but still remembers where it goes from there', () => {
    const first = fakeEditor();
    remember(first, key);
    first.scrollTo(840);
    const linked = fakeEditor();
    remember(linked, key, { restore: false });
    expect(linked.restoreViewState).not.toHaveBeenCalled();
    linked.scrollTo(120);
    const next = fakeEditor();
    remember(next, key);
    expect(next.restoreViewState).toHaveBeenCalledWith(state(120));
  });
});

describe('parseViewState', () => {
  it('ignores anything that is not a saved view', () => {
    for (const raw of [null, '', '{', 'null', '3', '{}', '{"viewState":{}}']) expect(parseViewState(raw)).toBeNull();
  });
});

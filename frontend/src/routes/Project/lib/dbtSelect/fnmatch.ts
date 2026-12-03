// Python's fnmatch and pathlib glob, as dbt's selector methods use them (plan 35).
// Case-sensitive, like fnmatch.fnmatch and Path.glob on macOS and Linux.

const cache = new Map<string, RegExp>();

/** fnmatch.translate(): `*` any run, `?` one character, `[seq]` / `[!seq]` a set; anchored. */
function translate(pattern: string): string {
  let out = '';
  let i = 0;
  const n = pattern.length;
  while (i < n) {
    const c = pattern[i];
    i += 1;
    if (c === '*') {
      if (!out.endsWith('.*')) out += '.*';
    } else if (c === '?') {
      out += '.';
    } else if (c === '[') {
      let j = i;
      if (j < n && pattern[j] === '!') j += 1;
      if (j < n && pattern[j] === ']') j += 1;
      while (j < n && pattern[j] !== ']') j += 1;
      if (j >= n) {
        out += '\\[';
      } else {
        let stuff = pattern.slice(i, j).replace(/\\/g, '\\\\');
        i = j + 1;
        if (stuff.startsWith('!')) stuff = `^${stuff.slice(1)}`;
        else if (stuff.startsWith('^') || stuff.startsWith('[')) stuff = `\\${stuff}`;
        out += `[${stuff}]`;
      }
    } else {
      out += c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
    }
  }
  return `^(?:${out})$`;
}

export function fnmatch(name: string, pattern: string): boolean {
  let re = cache.get(pattern);
  if (!re) {
    try {
      re = new RegExp(translate(pattern), 's');
    } catch {
      re = /(?!)/;
    }
    cache.set(pattern, re);
  }
  return re.test(name);
}

/** Path parts without empty and `.` segments ("./models//x/" → ["models", "x"]). */
export function pathParts(path: string): string[] {
  return path.split('/').filter((p) => p !== '' && p !== '.');
}

/**
 * Whether `Path(root).glob(pattern)` would yield `path` (relative to root). `**` matches zero or
 * more directories; a pattern ending in `/` or `**` yields directories only.
 */
export function globMatches(pattern: string, path: string, isDir: boolean): boolean {
  if (pattern.startsWith('/')) return false;
  const pat = pathParts(pattern);
  const parts = pathParts(path);
  if (pat.length === 0) return false;
  const dirOnly = pattern.endsWith('/') || pat[pat.length - 1] === '**';
  if (dirOnly && !isDir) return false;

  const match = (pi: number, si: number): boolean => {
    if (pi === pat.length) return si === parts.length;
    if (pat[pi] === '**') {
      // `**` consumes directories: never the last part of a file path
      const maxConsumed = isDir ? parts.length : parts.length - 1;
      for (let k = si; k <= maxConsumed; k += 1) {
        if (match(pi + 1, k)) return true;
      }
      return false;
    }
    return si < parts.length && fnmatch(parts[si], pat[pi]) && match(pi + 1, si + 1);
  };
  return match(0, 0);
}

// Vite plugin: `import code from './entry.ts?iife'` gives the module bundled by esbuild as a
// self-contained browser script (a string) that defines one global. The DAG's interactive HTML
// export inlines the selector engine and search this way, so the exported page runs the same
// code as the app instead of a hand-written copy (plan 35).
import path from 'node:path';
import { build } from 'esbuild';
import type { Plugin } from 'vite';

const SUFFIX = '?iife';

export function iifePlugin(globalName = 'wickdQuery'): Plugin {
  return {
    name: 'wickd-iife',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith(SUFFIX) || !importer) return null;
      const bare = source.slice(0, -SUFFIX.length);
      const resolved = await this.resolve(bare, importer, { skipSelf: true });
      return resolved ? `${resolved.id}${SUFFIX}` : null;
    },
    async load(id) {
      if (!id.endsWith(SUFFIX)) return null;
      const entry = id.slice(0, -SUFFIX.length);
      const result = await build({
        entryPoints: [entry],
        bundle: true,
        format: 'iife',
        globalName,
        target: 'es2018',
        minify: true,
        legalComments: 'none',
        write: false,
        metafile: true,
      });
      for (const input of Object.keys(result.metafile?.inputs ?? {})) {
        this.addWatchFile(path.resolve(input));
      }
      return `export default ${JSON.stringify(result.outputFiles[0].text)};`;
    },
  };
}

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The commit being built, shown on the start screen. Building it again gives the same files.
const readCommit = () => {
  try {
    const [id, date] = execFileSync('git', ['log', '-1', '--format=%H %cI'], { encoding: 'utf8' }).trim().split(' ');
    return { id, date };
  } catch {
    return null; // Built without git, for example from a downloaded archive.
  }
};

// Writes sw.js with the list of built files and a version that changes with them.
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const hash = createHash('sha256');
    const files = ['./'];
    for (const [name, file] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
      hash.update(name).update(file.type === 'chunk' ? file.code : file.source);
      if (name !== 'index.html') files.push(name); // Cached as ./
    }
    const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
      .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
      .replace('__FILES__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  }
});

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offline()],
  base: './', // Ensures relative assets work on GitHub Pages
  define: { __COMMIT__: JSON.stringify(readCommit()) },
  server: {
    port: 3000,
    open: true
  }
});

import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDir = mkdtempSync(join(tmpdir(), 'piano-sr-tests-'));
const outfile = join(tempDir, 'engine.test.mjs');

try {
  await build({
    entryPoints: ['tests/engine.test.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile
  });

  const result = spawnSync(process.execPath, ['--test', outfile], {
    stdio: 'inherit'
  });

  process.exitCode = result.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

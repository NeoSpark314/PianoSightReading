import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { restoreFile } from '../scripts/references.mjs';

test('verify all original files when the local archive is installed', async t => {
  const { works } = JSON.parse(readFileSync('references/catalog.json'));
  if (!works.some(w => w.files.some(f => existsSync(join('references', w.id, f.name))))) {
    return t.skip('Optional repertoire download absent');
  }
  for (const work of works) {
    for (const file of work.files) await restoreFile('references', work, file);
  }
});

test('restore only verified scores, resume offline and preserve changed files', async t => {
  const root = mkdtempSync(join(tmpdir(), 'piano-references-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const work = { id: 'example', edition: { sourceDirectory: 'https://www.mutopiaproject.org/ftp/test/' } };
  const file = { name: 'test.mid', bytes: 3, sha256: createHash('sha256').update('abc').digest('hex') };
  const path = join(root, work.id, file.name);
  await assert.rejects(restoreFile(root, work, file), /Missing/);
  await assert.rejects(restoreFile(root, work, file, true, () => new Response('xyz')), /mismatch/);
  await assert.rejects(restoreFile(root, work, file, true, () => new Response('', { status: 404 })), /404/);
  assert.equal(existsSync(path), false);
  assert.equal(await restoreFile(root, work, file, true, url => {
    assert.equal(url.href, work.edition.sourceDirectory + file.name);
    return new Response('abc');
  }), true);
  const offline = () => assert.fail('Unexpected download');
  assert.equal(await restoreFile(root, work, file, true, offline), false);
  await assert.rejects(restoreFile(root, work, { ...file, sha256: 'changed' }, true, offline), /mismatch/);
  await assert.rejects(restoreFile(root, work, { ...file, name: '../test.mid' }, true, offline), /path/);
  assert.equal(readFileSync(path, 'utf8'), 'abc');
});

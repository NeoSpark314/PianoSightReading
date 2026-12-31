import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../references/', import.meta.url));

export async function restoreFile(directory, work, file, download = false, request = fetch) {
  if (!/^[\w-]+$/.test(work.id) || !/^[\w-][\w.-]*$/.test(file.name)) {
    throw Error('Invalid catalog path');
  }
  const folder = join(directory, work.id);
  const target = join(folder, file.name);
  const label = work.id + '/' + file.name;
  if (existsSync(folder) && !lstatSync(folder).isDirectory()) throw Error('Unsafe folder: ' + folder);
  const verify = bytes => {
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) {
      throw Error('Size or SHA-256 mismatch for ' + label + '. Inspect the edition before replacing it.');
    }
  };
  if (existsSync(target)) {
    if (!lstatSync(target).isFile()) throw Error('Unsafe file: ' + label);
    verify(readFileSync(target));
    return false;
  }
  if (!download) throw Error('Missing ' + label + '. Run npm run references:download.');
  const url = new URL(file.name, work.edition.sourceDirectory);
  if (!url.href.startsWith('https://www.mutopiaproject.org/ftp/') &&
      !url.href.startsWith('https://raw.githubusercontent.com/musetrainer/library/')) {
    throw Error('Unrecognized score source: ' + url);
  }
  const response = await request(url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!response.ok) throw Error('HTTP ' + response.status + ' for ' + url);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > file.bytes) throw Error('Oversized response for ' + label);
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  verify(bytes);
  mkdirSync(folder, { recursive: true });
  writeFileSync(target, bytes, { flag: 'wx' });
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { works } = JSON.parse(readFileSync(join(root, 'catalog.json')));
  let total = 0, downloaded = 0;
  for (const work of works) {
    for (const file of work.files) {
      try {
        if (await restoreFile(root, work, file, process.argv.includes('--download'))) {
          console.log('Downloaded', work.id, file.name);
          downloaded++;
        }
        total++;
      } catch (error) {
        console.error(work.id, file.name, error.message, error.cause?.message ?? '');
        process.exitCode = 1;
        break;
      }
    }
    if (process.exitCode) break;
  }
  console.log(total, 'files verified,', downloaded, 'downloaded');
}

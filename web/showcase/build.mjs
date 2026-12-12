import { build } from 'esbuild';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

// Publish only this allowlist. The personal notebook stays on a separate origin.
const out = '../target/site';
const fonts = '../../memora-server/src/main/resources/static/assets';
await mkdir(out + '/photos', { recursive: true });
for (const name of ['mark.svg', 'dm-sans-license.txt', 'caveat-license.txt', 'fraunces-license.txt']) {
  await copyFile(fonts + '/' + name, out + '/' + name);
}
for (const file of await readdir('photos')) {
  if (/^[a-z]+\.webp$/.test(file)) await copyFile('photos/' + file, out + '/photos/' + file);
}
for (const name of ['index.html', 'credits.txt']) await copyFile(name, out + '/' + name);
await build({
  absWorkingDir: process.cwd(),
  entryPoints: ['main.tsx'],
  outfile: out + '/site.js',
  bundle: true,
  minify: true,
  loader: { '.woff2': 'dataurl', '.ttf': 'dataurl' },
  legalComments: 'inline',
  target: ['es2022', 'safari16.4'],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});

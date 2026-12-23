import { build } from 'esbuild';
import { policyPages } from './policies.mjs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

// Only these resources ship. The public build must work without a notebook or API.
const out = '../target/site';
const fonts = '../../memora-server/src/main/resources/static/assets';
const photos = ['fuji', 'coffee', 'sushi', 'street', 'clay', 'shop'].map(
  (name) => 'photos/' + name + '.webp',
);
const licenses = ['dm-sans-license.txt', 'caveat-license.txt', 'fraunces-license.txt'];
const inline = {};
await mkdir(out + '/photos', { recursive: true });
for (const path of ['mark.svg', ...licenses]) await copyFile(fonts + '/' + path, out + '/' + path);
for (const path of ['index.html', 'credits.txt', 'policies.css', ...photos]) await copyFile(path, out + '/' + path);

for (const [name, html] of Object.entries(policyPages())) await writeFile(out + '/' + name, html);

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

// The recruiter copy opens over file:// with no sibling files or setup.
const url = (type, body) => 'data:' + type + ';base64,' + body.toString('base64');
const get = (name) => readFile(out + '/' + name, 'utf8');
for (const path of photos) inline[path] = url('image/webp', await readFile(path));
inline['mark.svg'] = url('image/svg+xml', await readFile(out + '/mark.svg'));
inline['credits.txt'] = url(
  'text/plain;charset=utf-8',
  Buffer.from((await Promise.all(['credits.txt', ...licenses].map(get))).join('\n\n')),
);
const [html, css, js] = await Promise.all(['index.html', 'site.css', 'site.js'].map(get));
const file = html
  .replace('./mark.svg', inline['mark.svg'])
  .replaceAll('href="./privacy.html"', 'href="https://richard202019wang.github.io/Memora/privacy.html"')
  .replaceAll('href="./terms.html"', 'href="https://richard202019wang.github.io/Memora/terms.html"')
  .replace('<link rel="stylesheet" href="./site.css">', () => '<style>' + css + '</style>')
  .replace('<script src="./site.js" defer></script>', '')
  .replace(
    '</body>',
    () =>
      '<script id="assets" type="application/json">' +
      JSON.stringify(inline) +
      '</script><script>' +
      js.replace(/<\/script/gi, '<\\/script') +
      '</script></body>',
  );
await writeFile('../target/Memora.html', file);

import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.tsx'],
  outfile: '../memora-server/target/classes/static/assets/memora.js',
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: ['es2022', 'safari16.4'],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});

// Only the private map route loads WebGL. Keep scripts, styles and notices on this origin.
const { copyFile } = await import('node:fs/promises');
const assets = '../memora-server/target/classes/static/assets/';
await Promise.all(
  ['maplibre-gl.css', 'maplibre-gl.js', 'LICENSE.txt'].map((file) =>
    copyFile(
      'node_modules/maplibre-gl/dist/' + file,
      assets + (file === 'LICENSE.txt' ? 'maplibre-license.txt' : file),
    ),
  ),
);

await Promise.all(
  ['supercluster', 'kdbush'].map((pkg) =>
    copyFile('node_modules/' + pkg + '/LICENSE', assets + pkg + '-license.txt'),
  ),
);

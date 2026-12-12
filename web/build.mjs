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

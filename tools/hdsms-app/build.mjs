// H.DSMS 앱을 HTML 한 장으로 묶는다.
//   npm install --no-save esbuild
//   node tools/hdsms-app/build.mjs <내보낼 파일>
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const target = resolve(process.argv[2] ?? resolve(root, 'out/hdsms-app.html'));

const { outputFiles } = await build({
  entryPoints: [resolve(here, 'main.tsx')],
  bundle: true,
  write: false,
  outdir: 'out',
  jsx: 'automatic',
  minify: true,
  format: 'iife',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' },
  alias: { '@': root },
  nodePaths: [resolve(root, 'node_modules')],
  loader: { '.module.css': 'local-css' },
});
const text = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;

// 아티팩트는 다른 서버의 그림을 불러오지 못한다
const js = text('.js')
  .replace(
    /\/camp\/hell\/[a-z]+\.webp/g,
    (path) => `data:image/webp;base64,${readFileSync(resolve(root, `public${path}`), 'base64')}`
  )
  .replace(/<\/script/g, '<\\/script');

const page = readFileSync(resolve(here, 'index.html'), 'utf8')
  .replace('/*css*/', () => text('.css'))
  .replace('/*js*/', () => js);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, page);
console.log(target, `${Math.round(page.length / 1024)} KB`);

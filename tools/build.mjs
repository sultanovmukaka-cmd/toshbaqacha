// node tools/build.mjs          собрать dist для площадки
// node tools/build.mjs --serve  сборка с отладкой и сервер http://localhost:8150
import * as esbuild from 'esbuild';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const serve = process.argv.includes('--serve');
const out = serve ? 'dist-dev' : 'dist';
rmSync(out, { recursive: true, force: true });
cpSync('public', out, { recursive: true });
const ctx = await esbuild.context({ absWorkingDir: process.cwd(), entryPoints: [{ in: 'src/main.ts', out: 'game' }], bundle: true, loader: { '.woff2': 'binary' }, outdir: out, target: 'es2022', minify: !serve, define: { DEV: String(serve) } });
await ctx.rebuild();
if (serve) { await ctx.watch(); const s = await ctx.serve({ servedir: out, port: Number(process.env.PORT) || 8150 }); console.log('http://localhost:' + s.port); }
else await ctx.dispose();

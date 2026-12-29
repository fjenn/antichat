/**
 * Bundles a benchmark and runs it on Hermes, the engine the phones use.
 *
 *   HERMES=/path/to/hermes node tools/antichat/bench/run.mjs stream
 *
 * ESBUILD: a folder that holds esbuild in node_modules (it is not a
 * dependency of the app). Without HERMES the bundle runs on Node: fine for a
 * profile, not for numbers, because V8 compiles what Hermes interprets.
 */
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.APP_ROOT ?? path.join(here, '../../..'));
const require = createRequire(
  path.join(process.env.ESBUILD ?? root, 'package.json'),
);
const {build} = require('esbuild');
const name = process.argv[2] ?? 'stream';
const out = path.join(process.env.OUT ?? tmpdir(), `bench-${name}.js`);
mkdirSync(path.dirname(out), {recursive: true});

const DOUBLES = [
  [/^react-native-enriched-markdown$/, path.join(here, 'stubs/markdown.ts')],
  [/(^|\/)database$/, path.join(here, 'fakeDatabase.ts')],
];
// Everything native or visual: importable, never used on this path.
const EMPTY =
  /^(react|react-native|@env|whisper\.rn|@react-native.*|@dr\.pogodin\/.*|@nozbe\/.*|llama\.rn|react-native-.*|expo.*|@op-engineering\/.*|@gorhom\/.*)(\/.*)?$|(^|\/)(store|ModelStore|TTSStore|PalStore|services\/talents|primitives|locales|theme|files\/native|mcp\/permissions|tools\/chips)$/;

await build({
  entryPoints: [path.join(here, `${name}.ts`)],
  bundle: true,
  outfile: out,
  format: 'iife',
  target: 'es2020',
  // As the app's Babel preset does.
  supported: {
    'async-generator': false,
    'for-await': false,
    'async-await': false,
    'class-private-field': false,
    'class-field': false,
  },
  inject: [path.join(here, 'env.js')],
  define: {'process.env.NODE_ENV': '"production"'},
  absWorkingDir: root,
  nodePaths: [path.join(root, 'node_modules')],
  logLevel: 'error',
  minify: false,
  plugins: [
    {
      name: 'doubles',
      setup(plugin) {
        plugin.onResolve({filter: /.*/}, args => {
          if (args.kind === 'entry-point') {
            return null;
          }
          // Where the app is measured from another checkout.
          if (args.path.startsWith('../../../src/')) {
            return plugin.resolve(`./${args.path.slice(9)}`, {
              resolveDir: root,
              kind: args.kind,
              pluginData: 'done',
            });
          }
          if (args.pluginData === 'done') {
            return null;
          }
          for (const [pattern, file] of DOUBLES) {
            if (pattern.test(args.path)) {
              return {path: file};
            }
          }
          return EMPTY.test(args.path)
            ? {path: args.path, namespace: 'empty'}
            : null;
        });
        plugin.onLoad({filter: /.*/, namespace: 'empty'}, () => ({
          contents: `
            const make = () => new Proxy(function () {}, {
              get: (_, key) => key === Symbol.toPrimitive ? () => '' :
                key === '__esModule' ? true : key === 'then' ? undefined : make(),
              apply: () => make(),
              construct: () => make(),
            });
            module.exports = {__esModule: true, default: make(), Q: make(),
              exists: async () => true, haptics: {streamTick() {}},
              isToday: () => true};`,
        }));
      },
    },
  ],
});

const hermes = process.env.HERMES;
const only = process.argv[3];
const [command, args] = hermes
  ? [hermes, ['-O', '-w', '-Xes6-block-scoping', '-Xmicrotask-queue', out]]
  : [
      process.execPath,
      [...(process.env.NODE_ARGS ?? '').split(' ').filter(Boolean), out],
    ];
if (only) {
  const {readFileSync, writeFileSync} = await import('node:fs');
  writeFileSync(
    out,
    `globalThis.__only=${JSON.stringify(only)};\n${readFileSync(out)}`,
  );
}
const result = spawnSync(command, args, {stdio: 'inherit'});
process.exit(result.status ?? 1);

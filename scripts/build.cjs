const esbuild = require('esbuild');
const { build } = require('vite');
const path = require('path');

async function buildApp() {
  console.log('📦 Compilando aplicación para producción...');

  // 1. Compilar Renderer
  console.log('[Vite] Compilando Renderer...');
  await build({
    configFile: path.resolve(__dirname, '../vite.config.ts'),
    mode: 'production'
  });

  // 2. Compilar Main con esbuild (minificado)
  console.log('[esbuild] Compilando Main Process...');
  await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../src/main/main.ts')],
    bundle: true,
    platform: 'node',
    external: ['electron', 'serialport', '@serialport/*', 'bindings', 'node-gyp-build'],
    outfile: path.resolve(__dirname, '../dist/main/main.cjs'),
    format: 'cjs',
    minify: true,
    sourcemap: false
  });

  // 3. Compilar Preload con esbuild (minificado)
  console.log('[esbuild] Compilando Preload Script...');
  await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../src/preload/preload.ts')],
    bundle: true,
    platform: 'node',
    external: ['electron'],
    outfile: path.resolve(__dirname, '../dist/preload/preload.cjs'),
    format: 'cjs',
    minify: true,
    sourcemap: false
  });

  console.log('✅ Compilación de producción terminada con éxito. Ejecuta "npm run dist" para empaquetar.');
}

buildApp().catch(err => {
  console.error('❌ Error durante la compilación de producción:', err);
  process.exit(1);
});

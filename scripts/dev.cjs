const { spawn } = require('child_process');
const electron = require('electron');
const esbuild = require('esbuild');
const { createServer } = require('vite');
const path = require('path');

let electronProcess = null;
let isRestarting = false;

function startElectron(port) {
  isRestarting = true;
  if (electronProcess) {
    electronProcess.removeAllListeners('close');
    electronProcess.kill('SIGKILL');
  }

  // Pasar el puerto dinámico de Vite mediante variables de entorno
  const env = {
    ...process.env,
    VITE_PORT: port.toString()
  };

  electronProcess = spawn(electron, ['.'], { stdio: 'inherit', env });
  
  // Pequeño timeout para restablecer el flag
  setTimeout(() => {
    isRestarting = false;
  }, 500);

  electronProcess.on('close', (code) => {
    if (!isRestarting) {
      console.log(`[Electron] Proceso finalizado con código ${code}`);
      process.exit(code || 0);
    }
  });
}

async function startDev() {
  console.log('🚀 Iniciando entorno de desarrollo con mitigación de puertos...');

  // 1. Iniciar servidor Vite para el Renderer (deja que busque puerto si el 5173 está ocupado)
  const viteServer = await createServer({
    configFile: path.resolve(__dirname, '../vite.config.ts')
  });
  await viteServer.listen();
  
  // Obtener el puerto real asignado por Vite
  const actualPort = viteServer.httpServer ? viteServer.httpServer.address().port : 5173;
  console.log(`[Vite] Servidor Renderer activo en http://localhost:${actualPort}`);

  // Plugin de esbuild para reiniciar Electron tras compilar con éxito
  const electronRestartPlugin = {
    name: 'electron-restart',
    setup(build) {
      let isFirstBuild = true;
      build.onEnd(result => {
        if (result.errors.length > 0) {
          console.error('[esbuild] Compilación fallida con errores.');
          return;
        }
        console.log('[esbuild] Compilación exitosa.');
        if (!isFirstBuild) {
          startElectron(actualPort);
        } else {
          isFirstBuild = false;
        }
      });
    }
  };

  // 2. Compilar y vigilar el proceso Principal (Main)
  const mainContext = await esbuild.context({
    entryPoints: [path.resolve(__dirname, '../src/main/main.ts')],
    bundle: true,
    platform: 'node',
    external: ['electron', 'serialport', '@serialport/*', 'bindings', 'node-gyp-build'],
    outfile: path.resolve(__dirname, '../dist/main/main.cjs'),
    format: 'cjs',
    sourcemap: true,
    plugins: [electronRestartPlugin]
  });

  // 3. Compilar y vigilar el Preload script
  const preloadContext = await esbuild.context({
    entryPoints: [path.resolve(__dirname, '../src/preload/preload.ts')],
    bundle: true,
    platform: 'node',
    external: ['electron'],
    outfile: path.resolve(__dirname, '../dist/preload/preload.cjs'),
    format: 'cjs',
    sourcemap: true,
    plugins: [electronRestartPlugin]
  });

  // Iniciar vigías (watch)
  await mainContext.watch();
  await preloadContext.watch();
  console.log('[esbuild] Monitoreando cambios en Main y Preload...');

  // 4. Iniciar Electron por primera vez apuntando al puerto real de Vite
  startElectron(actualPort);

  // Limpieza al salir de la terminal
  process.on('SIGINT', async () => {
    console.log('\n👋 Cerrando procesos...');
    if (electronProcess) {
      electronProcess.kill('SIGINT');
    }
    await mainContext.dispose();
    await preloadContext.dispose();
    await viteServer.close();
    process.exit(0);
  });
}

startDev().catch(err => {
  console.error('Error al iniciar el entorno de desarrollo:', err);
  process.exit(1);
});

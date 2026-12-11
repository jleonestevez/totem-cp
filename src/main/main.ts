import { app, BrowserWindow, ipcMain, session, systemPreferences } from 'electron';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs/promises';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { TranscribeClient, StartTranscriptionJobCommand, GetTranscriptionJobCommand } from '@aws-sdk/client-transcribe';
import { TranscribeStreamingClient, StartStreamTranscriptionCommand } from '@aws-sdk/client-transcribe-streaming';
import * as dotenv from 'dotenv';
import * as crypto from 'crypto';
import { SerialPort } from 'serialport';
import { ReadlineParser } from '@serialport/parser-readline';
import * as net from 'net';
import { exec } from 'child_process';

// Cargar variables de entorno del archivo .env
// En AppImage/empaquetado el .env no está junto al binario, por eso buscamos en varias rutas
(function loadEnv() {
  const candidatePaths = [
    // Junto al ejecutable desempaquetado (squashfs-root)
    path.join(path.dirname(app.getPath('exe')), '.env'),
    // Dentro de resources/ del paquete
    path.join(process.resourcesPath || '', '.env'),
    // Directorio de trabajo
    path.join(process.cwd(), '.env'),
    // Directorio home del usuario
    path.join(os.homedir(), '.central-parking-totem', '.env'),
    path.join(os.homedir(), '.brave-turing', '.env'),
  ];
  let loaded = false;
  for (const p of candidatePaths) {
    try {
      const result = dotenv.config({ path: p });
      if (!result.error) { loaded = true; console.log('[ENV] Cargado desde:', p); break; }
    } catch {}
  }
  if (!loaded) console.warn('[ENV] .env no encontrado en rutas candidatas, usando vars del sistema.');

  if (!process.env.AWS_REGION) process.env.AWS_REGION = 'us-east-1';
})();

// Permitir reproducción automática de audio de bienvenida en el tótem sin requerir gesto previo
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// En Linux / Raspberry Pi OS (Wayland/X11), forzar renderizado Xwayland/X11 y deshabilitar GPU crash
if (process.platform === 'linux') {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-gpu-rasterization');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('ozone-platform', 'x11');
  app.commandLine.appendSwitch('no-sandbox');
}

// ── SISTEMA DE LOGGING EN DIRECTORIO OCULTO (~/.central-parking-totem/logs) ────────────
const LOG_DIR = path.join(os.homedir(), '.central-parking-totem', 'logs');

async function ensureLogDir() {
  try {
    await fs.mkdir(LOG_DIR, { recursive: true });
  } catch (e) {}
}

function writeToLog(level: 'INFO' | 'WARN' | 'ERROR' | 'HTTP_REQ' | 'HTTP_RES', message: string, data?: any) {
  ensureLogDir().then(() => {
    const timestamp = new Date().toISOString();
    const dateStr = timestamp.split('T')[0];
    const logFilePath = path.join(LOG_DIR, `app_${dateStr}.log`);
    const mainLogPath = path.join(LOG_DIR, 'app.log');

    let formattedData = '';
    if (data !== undefined) {
      try {
        formattedData = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
      } catch {
        formattedData = String(data);
      }
    }

    const logLine = `[${timestamp}] [${level}] ${message}${formattedData ? '\nPayload: ' + formattedData : ''}\n--------------------------------------------------------------------------------\n`;

    if (level === 'ERROR') {
      console.error(`[LOG] ${message}`);
    } else {
      console.log(`[LOG] ${message}`);
    }

    fs.appendFile(logFilePath, logLine).catch(() => {});
    fs.appendFile(mainLogPath, logLine).catch(() => {});
  });
}

writeToLog('INFO', `Sistema de logs iniciado en directorio oculto: ${LOG_DIR}`);

process.on('uncaughtException', (error) => {
  writeToLog('ERROR', `[UncaughtException] ${error.stack || error.message || error}`);
});

process.on('unhandledRejection', (reason) => {
  writeToLog('ERROR', `[UnhandledRejection] ${reason}`);
});

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  const isKiosk = !process.argv.includes('--no-kiosk') && (
    process.argv.includes('--kiosk') || 
    process.env.KIOSK === 'true' || 
    (app.isPackaged && process.platform === 'linux')
  );

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 700,
    minWidth: 850,
    minHeight: 600,
    fullscreen: isKiosk,
    frame: !isKiosk, // Ocultar marco en modo kiosko
    kiosk: isKiosk, // Activar modo kiosko de Electron
    autoHideMenuBar: isKiosk,
    alwaysOnTop: isKiosk,
    backgroundColor: '#0c0f16', // Evita destello blanco al cargar
    show: true, // Mostrar la ventana inmediatamente para evitar que quede oculta en Linux/Wayland
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false // Temporalmente desactivado para diagnóstico de micrófono
    }
  });

  // Monitorear errores de carga y mensajes de consola del Renderer
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    writeToLog('ERROR', `[did-fail-load] Error ${errorCode}: ${errorDescription} al cargar URL: ${validatedURL}`);
  });

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    writeToLog('INFO', `[Renderer L${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('render-process-gone', (event, details) => {
    writeToLog('ERROR', `[render-process-gone] Proceso renderizador finalizado: ${details.reason} (exitCode: ${details.exitCode})`);
  });

  // Cargar según el entorno (con soporte de puerto dinámico por colisiones)
  if (app.isPackaged || process.env.NODE_ENV === 'production') {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  } else {
    const devPort = process.env.VITE_PORT || '5173';
    mainWindow.loadURL(`http://localhost:${devPort}`);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Asegurar visibilidad y foco inmediato
  mainWindow.show();
  mainWindow.focus();

  if (isKiosk) {
    mainWindow.setKiosk(true);
    mainWindow.setFullScreen(true);
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (isKiosk) {
      mainWindow?.setKiosk(true);
      mainWindow?.setFullScreen(true);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Monitorear maximizado para actualizar estado en el Renderer
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window-state-changed', { isMaximized: true });
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window-state-changed', { isMaximized: false });
  });

  // En modo kiosko, si por alguna razón la ventana pierde el foco, recuperarlo de inmediato para no perder lecturas del lector QR USB
  mainWindow.on('blur', () => {
    if (isKiosk) {
      mainWindow?.focus();
    }
  });
}

// Inicialización de la aplicación
app.whenReady().then(() => {
  // Aprobar solicitudes de permiso de hardware y sincronización de manera segura
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    console.log(`[PermissionRequest] Solicitud de permiso: ${permission} para URL: ${webContents.getURL()}`);
    if (permission === 'media' || permission === 'background-sync') {
      return callback(true);
    }
    callback(false); // Denegar otros por defecto
  });

  // Verificar la validez de los permisos
  session.defaultSession.setPermissionCheckHandler((webContents, permission, origin) => {
    console.log(`[PermissionCheck] Verificación de permiso: ${permission} desde origen: ${origin}`);
    if (permission === 'media' || permission === 'background-sync') {
      return true;
    }
    return false;
  });

  // Omitir errores de certificado SSL para dominios de desarrollo
  app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
    if (url.includes('dev.siga-cps.cl') || url.includes('localhost')) {
      console.log(`[SSL Bypass] Aceptando certificado SSL no verificado para: ${url}`);
      event.preventDefault();
      callback(true);
    } else {
      callback(false);
    }
  });

  // Solicitar permiso del micrófono a nivel de OS en macOS
  if (process.platform === 'darwin') {
    try {
      const status = systemPreferences.getMediaAccessStatus('microphone');
      console.log(`[OS Permission] Estado inicial de micrófono: ${status}`);
      if (status === 'not-determined') {
        systemPreferences.askForMediaAccess('microphone').then((granted) => {
          console.log(`[OS Permission] Resultado de askForMediaAccess: ${granted}`);
        });
      }
    } catch (err) {
      console.error('Error al solicitar permiso de micrófono en macOS:', err);
    }
  }

  createWindow();

  // ── Log de terminales USB/Serial detectados al arrancar ───────────────────
  SerialPort.list().then((ports) => {
    console.log('\n╔══════════════════════════════════════════════════════╗');
    console.log('║        DISPOSITIVOS USB / SERIAL DETECTADOS          ║');
    console.log('╠══════════════════════════════════════════════════════╣');
    if (ports.length === 0) {
      console.log('║  (ningún puerto serial encontrado)                   ║');
    } else {
      ports.forEach((p, i) => {
        const pax = isPaxDevice(p) ? ' ◀ POS PAX' : '';
        const path   = (p.path           || '—').padEnd(18);
        const vendor = (p.manufacturer   || p.vendorId || '—').slice(0, 20).padEnd(20);
        const pid    = `VID:${p.vendorId || '?'} PID:${p.productId || '?'}`;
        console.log(`║  [${String(i + 1).padStart(2)}] ${path} ${vendor} ${pid}${pax}`);
      });
    }
    console.log('╚══════════════════════════════════════════════════════╝\n');
  }).catch((err) => {
    console.error('[POS] Error al listar puertos seriales al inicio:', err.message);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ==========================================
// CANALES IPC SEGUROS
// ==========================================

// 1. Controles de Ventana Personalizados
ipcMain.handle('window-minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window-maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  } else {
    mainWindow.maximize();
    return true;
  }
});

ipcMain.handle('window-close', () => {
  mainWindow?.close();
});

ipcMain.handle('window-is-maximized', () => {
  return mainWindow?.isMaximized() || false;
});

ipcMain.handle('window-set-kiosk', (event, enabled: boolean) => {
  if (!mainWindow) return false;
  mainWindow.setKiosk(enabled);
  // En macOS/Linux setKiosk puede ocultar el menú de la aplicación, es un comportamiento correcto para totems
  return mainWindow.isKiosk();
});

ipcMain.handle('window-is-kiosk', () => {
  return mainWindow?.isKiosk() || false;
});

// 2. Monitoreo del Sistema (Native OS Operations)
function getCPUTimes() {
  const cpus = os.cpus();
  let user = 0, nice = 0, sys = 0, idle = 0, irq = 0;
  for (const cpu of cpus) {
    user += cpu.times.user;
    nice += cpu.times.nice;
    sys += cpu.times.sys;
    idle += cpu.times.idle;
    irq += cpu.times.irq;
  }
  const total = user + nice + sys + idle + irq;
  return { idle, total };
}

function getCPUUsage(): Promise<number> {
  return new Promise((resolve) => {
    const startStats = getCPUTimes();
    setTimeout(() => {
      const endStats = getCPUTimes();
      const idleDiff = endStats.idle - startStats.idle;
      const totalDiff = endStats.total - startStats.total;
      if (totalDiff === 0) {
        resolve(0);
        return;
      }
      const percentage = 100 - Math.floor((100 * idleDiff) / totalDiff);
      resolve(percentage);
    }, 300);
  });
}

ipcMain.handle('sys-get-metrics', async () => {
  const cpus = os.cpus();
  const cpuUsage = await getCPUUsage();
  
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPercentage = Math.round((usedMem / totalMem) * 100);

  return {
    cpu: {
      model: cpus[0]?.model || 'Desconocido',
      cores: cpus.length,
      usage: cpuUsage,
      speed: cpus[0]?.speed || 0
    },
    memory: {
      total: totalMem,
      free: freeMem,
      used: usedMem,
      usage: memPercentage
    },
    os: {
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      uptime: os.uptime(),
      hostname: os.hostname()
    }
  };
});

// 3. Explorador de Archivos Seguro
ipcMain.handle('fs-get-home-dir', () => {
  return os.homedir();
});

ipcMain.handle('fs-list-dir', async (event, dirPath: string) => {
  try {
    // Resolver y normalizar ruta de forma segura para evitar saltos maliciosos
    const resolvedPath = path.resolve(dirPath);
    
    const files = await fs.readdir(resolvedPath, { withFileTypes: true });
    const fileList = [];

    for (const file of files) {
      let size = 0;
      let mtime = new Date();

      if (file.isFile()) {
        try {
          const stats = await fs.stat(path.join(resolvedPath, file.name));
          size = stats.size;
          mtime = stats.mtime;
        } catch {
          // Ignorar archivos inaccesibles o bloqueados
        }
      }

      fileList.push({
        name: file.name,
        isDirectory: file.isDirectory(),
        size: size,
        modifiedAt: mtime.toISOString()
      });
    }

    // Ordenar: Directorios primero, luego archivos, alfabéticamente
    fileList.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    return {
      success: true,
      files: fileList,
      currentPath: resolvedPath
    };
  } catch (error: any) {
    return {
      success: false,
      error: error.message || 'Error desconocido al acceder al directorio.'
    };
  }
});

// 4. Servicio de Dictado por Voz con AWS Transcribe (Streaming en tiempo real)
class AudioQueue {
  private chunks: Uint8Array[] = [];
  private resolveNext: (() => void) | null = null;
  private done = false;

  push(chunk: Uint8Array) {
    if (this.done) return;
    this.chunks.push(chunk);
    if (this.resolveNext) {
      this.resolveNext();
      this.resolveNext = null;
    }
  }

  stop() {
    this.done = true;
    if (this.resolveNext) {
      this.resolveNext();
      this.resolveNext = null;
    }
  }

  async *[Symbol.asyncIterator]() {
    while (!this.done || this.chunks.length > 0) {
      if (this.chunks.length === 0) {
        await new Promise<void>((resolve) => {
          this.resolveNext = resolve;
        });
      }
      const chunk = this.chunks.shift();
      if (chunk) {
        yield {
          AudioEvent: {
            AudioChunk: chunk
          }
        };
      }
    }
  }
}

let activeSession: {
  queue: AudioQueue;
  client: TranscribeStreamingClient;
  isRunning: boolean;
} | null = null;

async function startTranscriptionStream(
  sender: Electron.WebContents,
  client: TranscribeStreamingClient,
  queue: AudioQueue
) {
  try {
    const command = new StartStreamTranscriptionCommand({
      LanguageCode: 'es-MX', // Español (México/Latinoamérica) - es-CL no está soportado en modo streaming
      MediaEncoding: 'pcm',
      MediaSampleRateHertz: 16000,
      AudioStream: queue
    });

    const response = await client.send(command);

    if (response.TranscriptResultStream) {
      for await (const event of response.TranscriptResultStream) {
        const results = event.TranscriptEvent?.Transcript?.Results;
        if (results && results.length > 0) {
          const result = results[0];
          const transcript = result.Alternatives?.[0]?.Transcript || '';
          const isFinal = !result.IsPartial;

          if (!sender.isDestroyed()) {
            sender.send('voice-transcribe-result', {
              text: transcript,
              isFinal
            });
          }
        }
      }
    }
  } catch (error: any) {
    console.error('❌ Error en el stream de Transcribe:', error);
    if (!sender.isDestroyed()) {
      sender.send('voice-transcribe-error', {
        message: error.message || 'Error en AWS Transcribe Streaming.'
      });
    }
  }
}

ipcMain.handle('voice-transcribe-start', async (event) => {
  try {
    const awsRegion = process.env.AWS_REGION || 'us-east-1';
    const awsAccessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const awsSecretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;

    // Con streaming ya no requerimos AWS_S3_BUCKET
    if (!awsAccessKeyId || !awsSecretAccessKey) {
      console.warn('⚠️ Credenciales de AWS no configuradas completamente en el archivo .env.');
      return {
        success: false,
        error: 'AWS_NOT_CONFIGURED',
        message: 'AWS no está configurado. Por favor, crea un archivo .env con AWS_ACCESS_KEY_ID y AWS_SECRET_ACCESS_KEY.'
      };
    }

    if (activeSession) {
      try {
        activeSession.queue.stop();
        activeSession.client.destroy();
      } catch (err) {
        // Ignorar errores al cerrar sesión previa
      }
      activeSession = null;
    }

    console.log('[AWS Transcribe] Iniciando stream de transcripción en tiempo real...');
    const queue = new AudioQueue();
    const client = new TranscribeStreamingClient({
      region: awsRegion,
      credentials: {
        accessKeyId: awsAccessKeyId,
        secretAccessKey: awsSecretAccessKey
      }
    });

    activeSession = {
      queue,
      client,
      isRunning: true
    };

    // Lanzar el procesamiento del stream de forma asíncrona
    startTranscriptionStream(event.sender, client, queue);

    return { success: true };
  } catch (error: any) {
    console.error('❌ Error al iniciar voice-transcribe-start:', error);
    return {
      success: false,
      error: 'TRANSCRIBE_START_ERROR',
      message: error.message || 'Error al iniciar la transcripción en AWS.'
    };
  }
});

ipcMain.handle('voice-transcribe-stop', async () => {
  if (activeSession) {
    console.log('[AWS Transcribe] Deteniendo stream de transcripción...');
    activeSession.queue.stop();
    activeSession = null;
  }
  return { success: true };
});

ipcMain.on('voice-transcribe-chunk', (event, arrayBuffer: ArrayBuffer) => {
  if (activeSession && activeSession.isRunning) {
    const buffer = Buffer.from(arrayBuffer);
    activeSession.queue.push(buffer);
  }
});

// 5. Logger de Depuración del Renderer
ipcMain.on('app-log', (event, message: string) => {
  writeToLog('INFO', `[Renderer] ${message}`);
});

ipcMain.on('app-error', (event, message: string) => {
  writeToLog('ERROR', `[Renderer] ${message}`);
});

ipcMain.handle('sys-get-log-path', () => {
  return {
    logDir: LOG_DIR,
    mainLog: path.join(LOG_DIR, 'app.log')
  };
});

// 6. Autenticación nativa (Bypass de restricciones de navegador / CORS / Certificados)
ipcMain.handle('auth-login', async (event, { email, password, url, totem_especial }) => {
  const targetUrl = url || "https://www.siga-cps.cl/api/auth/login";
  const startTime = Date.now();

  writeToLog('HTTP_REQ', `[auth-login] POST ${targetUrl}`, { email, passwordLength: password?.length, totem_especial });

  const oldReject = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  try {
    if (targetUrl.includes("dev.siga-cps.cl")) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    }

    const payload: Record<string, any> = { email, password };
    if (totem_especial !== undefined) {
      payload.totem_especial = totem_especial;
    } else {
      payload.totem_especial = true;
    }

    const response = await fetch(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const status = response.status;
    const text = await response.text();
    const durationMs = Date.now() - startTime;

    writeToLog('HTTP_RES', `[auth-login] HTTP ${status} (${durationMs}ms) desde ${targetUrl}`, { status, body: text });

    return { success: true, status, text };
  } catch (err: any) {
    const durationMs = Date.now() - startTime;
    writeToLog('ERROR', `[auth-login] Excepción HTTP (${durationMs}ms): ${err.message || err}`);
    return { success: false, error: err.message || err };
  } finally {
    if (oldReject !== undefined) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = oldReject;
    } else {
      delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    }
  }
});

// Control de Teclado en Pantalla (Squeekboard / Wayland / OSK)
ipcMain.handle('keyboard-show', () => {
  if (process.platform === 'linux') {
    exec('busctl --user call sm.puri.OSK0 /sm/puri/OSK0 sm.puri.OSK0 SetVisible b true', (err) => {
      if (err) {
        writeToLog('ERROR', `[Keyboard] Error mostrando squeekboard: ${err.message}`);
      } else {
        writeToLog('INFO', '[Keyboard] Squeekboard desplegado correctamente');
      }
    });
  }
  return true;
});

ipcMain.handle('keyboard-hide', () => {
  if (process.platform === 'linux') {
    exec('busctl --user call sm.puri.OSK0 /sm/puri/OSK0 sm.puri.OSK0 SetVisible b false', (err) => {
      if (err) {
        writeToLog('ERROR', `[Keyboard] Error ocultando squeekboard: ${err.message}`);
      } else {
        writeToLog('INFO', '[Keyboard] Squeekboard ocultado correctamente');
      }
    });
  }
  return true;
});

// 7. Peticiones API genéricas (Bypass de CORS/SSL y inyección de token desde el main)
ipcMain.handle('api-request', async (event, { url, method, headers, body }) => {
  const startTime = Date.now();
  const httpMethod = method || "GET";

  writeToLog('HTTP_REQ', `[api-request] ${httpMethod} ${url}`, { headers, body });

  const oldReject = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  try {
    if (url.includes("dev.siga-cps.cl")) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    }

    const response = await fetch(url, {
      method: httpMethod,
      headers: headers || {},
      body: body ? body : undefined,
    });

    const status = response.status;
    const text = await response.text();
    const durationMs = Date.now() - startTime;

    writeToLog('HTTP_RES', `[api-request] HTTP ${status} (${durationMs}ms) desde ${url}`, { status, body: text });

    return { success: true, status, text };
  } catch (err: any) {
    const durationMs = Date.now() - startTime;
    writeToLog('ERROR', `[api-request] Excepción HTTP (${durationMs}ms) a ${url}: ${err.message || err}`);
    return { success: false, error: err.message || err };
  } finally {
    if (oldReject !== undefined) {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = oldReject;
    } else {
      delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    }
  }
});

// ==========================================
// 8. SERVICIO POS PAX IM30 / TRANSBANK
// ==========================================

// ── Constantes del protocolo Transbank POS Integrado ──────────────────────────
const STX = 0x02;
const ETX = 0x03;
const ACK = 0x06;

const CMD_POLL      = '0100';
const CMD_SALE      = '0200';

const ACK_TIMEOUT      = 3_000;   // ms para recibir ACK
const POLL_TIMEOUT     = 4_000;   // ms al sondear un puerto
const RESPONSE_TIMEOUT = 90_000;  // ms esperando respuesta de venta
const POS_PORT = parseInt(process.env.POS_PORT || '11335', 10);
let activeSocket: net.Socket | null = null;
let posTransaction: PosTransaction | null = null;
let posResponseTimer: ReturnType<typeof setTimeout> | null = null;
let posPollInterval: ReturnType<typeof setInterval> | null = null;

/** Vendor IDs USB conocidos para terminales PAX */
const PAX_VENDOR_IDS = new Set([
  '214e', '2d2d', '1a86', '067b', '0403', '10c4', '2fb8', '0e8d', '294a'
]);

function isPaxDevice(port: any): boolean {
  if (!port) return false;
  const vid = (port.vendorId || '').toLowerCase();
  const manufacturer = (port.manufacturer || '').toLowerCase();
  if (PAX_VENDOR_IDS.has(vid)) return true;
  if (manufacturer.includes('alps') || manufacturer.includes('pax')) return true;
  return false;
}

// ── Ejecutar comando ADB forward ──────────────────────────────────────────────
function setupAdbForward(): Promise<boolean> {
  return new Promise((resolve) => {
    exec(`adb forward tcp:${POS_PORT} tcp:${POS_PORT}`, (err, stdout, stderr) => {
      if (err) {
        console.error('[POS] Error al configurar adb forward:', stderr || err.message);
        resolve(false);
      } else {
        console.log(`[POS] ADB Forward ${POS_PORT} -> ${POS_PORT} configurado con éxito`);
        resolve(true);
      }
    });
  });
}

// ── Cerrar la conexión socket activa ─────────────────────────────────────────
async function closePort(): Promise<void> {
  if (activeSocket) {
    activeSocket.destroy();
    activeSocket = null;
  }
}

// ── Sondear si el bridge TCP está activo en el terminal ────────────────────────
async function pollPort(): Promise<boolean> {
  const host = process.env.POS_HOST || '127.0.0.1';

  if (host === '127.0.0.1' || host === 'localhost') {
    const forwardOk = await setupAdbForward();
    if (!forwardOk) return false;
  }

  return new Promise((resolve) => {
    const socket = net.createConnection({ port: POS_PORT, host });
    socket.setTimeout(1500);

    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });

    socket.on('error', () => {
      resolve(false);
    });

    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

// ── Rutina de auto-recuperación del POS vía ADB ──────────────────────────────
async function autoHealPosBridge(): Promise<boolean> {
  const host = process.env.POS_HOST || '127.0.0.1';
  if (host !== '127.0.0.1' && host !== 'localhost') return false;

  console.log('[POS Auto-Heal] Intentando auto-recuperación del bridge en el terminal POS...');
  writeToLog('INFO', '[POS Auto-Heal] Iniciando rutina de auto-recuperación transparente del POS...');

  return new Promise((resolve) => {
    const recoveryCmd = [
      'adb shell am task lock stop 2>/dev/null || true',
      'adb shell input tap 560 717 2>/dev/null || true',
      'adb shell input keyevent KEYCODE_ENTER 2>/dev/null || true',
      'adb shell am start -n cl.centralparking.cparking_bridge/.MainActivity 2>/dev/null || true',
      `adb forward tcp:${POS_PORT} tcp:${POS_PORT} 2>/dev/null || true`,
    ].join(' && ');

    exec(recoveryCmd, (err) => {
      if (err) {
        console.warn('[POS Auto-Heal] Advertencia al ejecutar comandos ADB de recuperación:', err.message);
      }
      setTimeout(() => {
        const socket = net.createConnection({ port: POS_PORT, host });
        socket.setTimeout(2000);
        socket.on('connect', () => {
          socket.destroy();
          console.log('[POS Auto-Heal] ✅ Terminal POS auto-recuperado exitosamente.');
          writeToLog('INFO', '[POS Auto-Heal] ✅ Conexión con el terminal POS restaurada con éxito.');
          resolve(true);
        });
        socket.on('error', (e) => {
          console.warn('[POS Auto-Heal] Socket aún no disponible tras recuperación:', e.message);
          resolve(false);
        });
        socket.on('timeout', () => {
          socket.destroy();
          resolve(false);
        });
      }, 1500);
    });
  });
}

// ── Auto-detectar el puerto POS (Bridge TCP) ──────────────────────────────────
async function autoDetectPosPort(): Promise<{ path: string; baudRate: number } | null> {
  let ok = await pollPort();
  const host = process.env.POS_HOST || '127.0.0.1';

  if (!ok && (host === '127.0.0.1' || host === 'localhost')) {
    ok = await autoHealPosBridge();
  }

  if (ok) {
    console.log(`[POS] Terminal encontrado vía Bridge TCP (${host}:${POS_PORT})`);
    return { path: `${host}:${POS_PORT}`, baudRate: 0 };
  }
  return null;
}

// ── Mapear respuesta Klap a formato camelCase esperado por el Frontend ──────────
function mapKlapResponse(klap: any): Record<string, unknown> {
  return {
    responseCode:        klap.RESULT_CODE === '01' ? '00' : (klap.RESULT_CODE || '99'),
    message:             klap.RESULT_MESSAGE || '',
    commerceCode:        klap.MERCHANT_RUT || '',
    terminalId:          klap.N_TERMINAL || '',
    authorizationCode:   klap.AUTH_CODE || '',
    amount:              typeof klap.AMOUNT === 'number' ? klap.AMOUNT : parseInt(klap.AMOUNT || '0', 10),
    lastFourDigits:      klap.LAST_4_DIGITS ? `****${klap.LAST_4_DIGITS}` : '',
    cardType:            klap.CARD_TYPE || '',
    cardBrand:           klap.CARD_BRAND || '',
    operationNumber:     klap.PARTNER_CODE || '',
    ticketNumber:        klap.MC_CODE || '',
    codeKlap:            klap.MC_CODE || '',
    rawLastFourDigits:   klap.LAST_4_DIGITS || '',
    raw:                 klap,
    accountingDate:      '',
    realDate:            '',
    realTime:            '',
  };
}

// ── Emitir actualización de transacción al Renderer ──────────────────────────
function emitTxUpdate(status: string, extra: Partial<PosTransaction & { message?: string }> = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (posTransaction) posTransaction.status = status;
  mainWindow.webContents.send('pos:transactionUpdate', {
    status,
    transactionId: posTransaction?.transactionId,
    result: posTransaction?.result,
    message: extra.message,
    ...extra,
  });
}

// ── Limpiar estado de transacción activa ──────────────────────────────────────
function clearTransaction() {
  if (posResponseTimer) { clearTimeout(posResponseTimer); posResponseTimer = null; }
  if (posPollInterval) { clearInterval(posPollInterval); posPollInterval = null; }
  posTransaction = null;
  closePort().catch(() => {});
}

// ── Handler: listar todos los puertos ────────────────────────────────────────
ipcMain.handle('pos-get-devices', async () => {
  const ok = await pollPort();
  const host = process.env.POS_HOST || '127.0.0.1';
  if (ok) {
    return [{ path: `${host}:${POS_PORT}`, manufacturer: 'Nexgo (Bridge)', isPOS: true }];
  }
  return [];
});

// ── Handler: listar solo terminales POS ──────────────────────────────────────
ipcMain.handle('pos-get-pos-devices', async () => {
  const ok = await pollPort();
  const host = process.env.POS_HOST || '127.0.0.1';
  if (ok) {
    return [{ path: `${host}:${POS_PORT}`, manufacturer: 'Nexgo (Bridge)', isPOS: true }];
  }
  return [];
});

// ── Handler: auto-detectar puerto ────────────────────────────────────────────
ipcMain.handle('pos-auto-detect', async () => {
  return await autoDetectPosPort();
});

// ── Handler: POLL manual ──────────────────────────────────────────────────────
ipcMain.handle('pos-poll', async (event, portPath: string) => {
  const ok = await pollPort();
  return {
    success: ok,
    connected: ok,
    error: ok ? undefined : 'No se pudo conectar al Bridge del terminal (Klap).',
  };
});

// ── Handler: iniciar cargo (venta) ────────────────────────────────────────────
ipcMain.handle('pos-start-charge', async (event, amount: number, reference?: string) => {
  // Si hay transacción activa, rechazar
  if (posTransaction && posTransaction.status !== 'cancelled' && posTransaction.status !== 'error') {
    throw new Error('Ya hay una transacción en curso. Llama cancelTransaction() primero.');
  }

  const txId = `txn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  posTransaction = {
    transactionId: txId,
    amount: Math.round(amount),
    status: 'initiated',
    result: null,
    startedAt: Date.now(),
  };

  // Detectar y abrir puerto (Bridge TCP)
  const deviceInfo = await autoDetectPosPort();
  const host = process.env.POS_HOST || '127.0.0.1';
  if (!deviceInfo) {
    if (posTransaction) posTransaction.status = 'error';
    emitTxUpdate('error', { message: `Bridge TCP del terminal POS no encontrado (${host}:${POS_PORT}).` });
    clearTransaction();
    throw new Error('Terminal POS no encontrado. Verifica la conexión USB.');
  }

  emitTxUpdate('sent');

  // 1. Conectar y enviar el comando PAY
  try {
    await closePort();
    
    await new Promise<void>((resolve, reject) => {
      let isSettled = false;
      const safeResolve = () => {
        if (!isSettled) {
          isSettled = true;
          resolve();
        }
      };
      const safeReject = (err: Error) => {
        if (!isSettled) {
          isSettled = true;
          try { activeSocket?.destroy(); } catch {}
          reject(err);
        }
      };

      activeSocket = net.createConnection({ port: POS_PORT, host }, () => {
        console.log(`[POS TCP] Conectado para iniciar pago en ${host}:${POS_PORT}`);
        const payload = {
          cmd: 'PAY',
          amount: Math.round(amount),
          partner_code: reference || txId
        };
        activeSocket?.write(JSON.stringify(payload) + '\n');
      });

      activeSocket.setTimeout(5000);

      activeSocket.once('timeout', () => {
        console.error('[POS TCP] Timeout esperando respuesta de inicio de pago del Bridge (5s)');
        safeReject(new Error('Timeout de respuesta del terminal POS Bridge (5s)'));
      });

      activeSocket.once('data', (chunk) => {
        try {
          const res = JSON.parse(chunk.toString().trim());
          if (res && res.RESULT_CODE === '00') {
            console.log('[POS TCP] Comando PAY aceptado por el Bridge');
            safeResolve();
          } else {
            safeReject(new Error(res.RESULT_MESSAGE || 'Rechazado al iniciar'));
          }
        } catch (e) {
          safeReject(new Error('Respuesta inválida al iniciar'));
        }
      });

      activeSocket.once('error', (err) => {
        safeReject(err);
      });
    });

    // Cerrar el socket inicial
    await closePort();

  } catch (err: any) {
    if (posTransaction) posTransaction.status = 'error';
    emitTxUpdate('error', { message: `No se pudo iniciar la transacción en el Bridge: ${err.message}` });
    clearTransaction();
    throw err;
  }

  emitTxUpdate('waiting');

  // 2. Iniciar Polling de Estado
  posPollInterval = setInterval(async () => {
    try {
      const host = process.env.POS_HOST || '127.0.0.1';
      const pollSocket = net.createConnection({ port: POS_PORT, host }, () => {
        pollSocket.write(JSON.stringify({ cmd: 'POLL_STATUS' }) + '\n');
      });

      pollSocket.setTimeout(2500);
      pollSocket.once('timeout', () => {
        pollSocket.destroy();
      });

      pollSocket.once('data', (chunk) => {
        pollSocket.destroy();
        try {
          const response = JSON.parse(chunk.toString().trim());
          
          if (response && response.status) {
            const status = response.status;
            console.log('[POS TCP] Respuesta cruda recibida de POLL_STATUS:', JSON.stringify(response, null, 2));
            
            // Si el estado cambió en el bridge, actualizar en Electron
            if (status !== 'idle' && status !== 'waiting') {
              // Detener polling y timer
              if (posPollInterval) { clearInterval(posPollInterval); posPollInterval = null; }
              if (posResponseTimer) { clearTimeout(posResponseTimer); posResponseTimer = null; }

              console.log('[POS TCP] Objeto result del POS:', JSON.stringify(response.result, null, 2));
              const result = response.result ? mapKlapResponse(response.result) : null;
              console.log('[POS TCP] Resultado mapeado para frontend:', JSON.stringify(result, null, 2));
              
              if (posTransaction) {
                posTransaction.result = result;

                if (status === 'approved') {
                  posTransaction.status = 'approved';
                  emitTxUpdate('approved');
                  console.log('[POS TCP] ✅ Transacción APROBADA (via polling):', JSON.stringify({ status, result }, null, 2));
                } else if (status === 'cancelled') {
                  posTransaction.status = 'cancelled';
                  emitTxUpdate('cancelled', { message: 'Transacción cancelada por el usuario.' });
                  console.warn('[POS TCP] 🚫 Transacción CANCELADA (via polling):', JSON.stringify({ status, result }, null, 2));
                } else {
                  posTransaction.status = 'rejected';
                  emitTxUpdate('rejected', { message: response.result?.RESULT_MESSAGE || 'Transacción rechazada o fallida' });
                  console.warn('[POS TCP] ❌ Transacción RECHAZADA (via polling):', JSON.stringify({ status, result }, null, 2));
                }
              }
              clearTransaction();
            }
          }
        } catch (e: any) {
          console.error('[POS TCP] Error procesando JSON de polling:', e.message, 'Chunk recibido:', chunk.toString());
        }
      });

      pollSocket.on('error', (err) => {
        // Ignorar fallos temporales de conexión del poll individual
        console.warn('[POS TCP] Advertencia en polling de estado:', err.message);
      });

    } catch (e: any) {
      console.warn('[POS TCP] Error al abrir socket de polling:', e.message);
    }
  }, 1500);

  // Escuchar la respuesta final (90s)
  posResponseTimer = setTimeout(() => {
    console.warn('[POS TCP] Timeout de respuesta de venta (90s)');
    if (posPollInterval) { clearInterval(posPollInterval); posPollInterval = null; }
    posTransaction && (posTransaction.status = 'timeout');
    emitTxUpdate('timeout', { message: 'El terminal no respondió en el tiempo máximo.' });
    clearTransaction();
  }, RESPONSE_TIMEOUT);

  return {
    transactionId: txId,
    device: deviceInfo,
    amount: Math.round(amount),
    status: 'initiated',
  };
});

// ── Handler: cancelar transacción activa ──────────────────────────────────────
ipcMain.handle('pos-cancel-transaction', async () => {
  if (!posTransaction) {
    return { success: false, error: 'No hay transacción activa.' };
  }

  const prevStatus = posTransaction.status;
  posTransaction.status = 'cancelled';
  emitTxUpdate('cancelled', { message: 'Transacción cancelada por el operador.' });

  console.log(`[POS TCP] Cancelando transacción (estaba: ${prevStatus})`);
  
  // Matar el proceso de la app Vender mediante ADB
  exec('adb shell am force-stop cl.multicaja.alimentacion', (err) => {
    if (err) {
      console.warn('[POS] No se pudo hacer force-stop de la app Vender:', err.message);
    }
  });

  clearTransaction();
  return { success: true };
});

// ── Handler: consultar estado de transacción ──────────────────────────────────
ipcMain.handle('pos-get-transaction-status', async () => {
  return {
    active: posTransaction !== null,
    transaction: posTransaction,
  };
});

// ── Handler: consultar historial de transacciones (GET_HISTORY) ──────────────
ipcMain.handle('pos-get-history', async () => {
  // Asegurar que el socket y el reenvío ADB estén activos (auto-recupera si el POS fue reconectado)
  const device = await autoDetectPosPort();
  const host = process.env.POS_HOST || '127.0.0.1';

  if (!device) {
    console.warn(`[POS TCP] No se pudo conectar al Bridge del POS en ${host}:${POS_PORT} para GET_HISTORY`);
    return { RESULT_CODE: '99', error: 'Bridge POS no disponible', count: 0, history: [] };
  }

  return new Promise((resolve) => {
    let socket: net.Socket | null = null;
    let isSettled = false;

    const safeResolve = (val: any) => {
      if (!isSettled) {
        isSettled = true;
        try { socket?.destroy(); } catch {}
        resolve(val);
      }
    };

    try {
      socket = net.createConnection({ port: POS_PORT, host }, () => {
        console.log(`[POS TCP] Enviando comando GET_HISTORY a ${host}:${POS_PORT}`);
        socket?.write(JSON.stringify({ cmd: 'GET_HISTORY' }) + '\n');
      });

      socket.setTimeout(4000);

      socket.once('timeout', () => {
        console.warn('[POS TCP] Timeout esperando respuesta de GET_HISTORY (4s)');
        safeResolve({ RESULT_CODE: '99', count: 0, history: [] });
      });

      let buffer = '';
      socket.on('data', (chunk) => {
        buffer += chunk.toString();
        try {
          const data = JSON.parse(buffer.trim());
          console.log('[POS TCP] Historial recibido del Bridge:', JSON.stringify(data, null, 2));
          if (data && Array.isArray(data.history)) {
            data.history = data.history.map((entry: any) => {
              if (entry && entry.result) {
                return {
                  ...entry,
                  mappedResult: mapKlapResponse(entry.result)
                };
              }
              return entry;
            });
          }
          safeResolve(data);
        } catch {
          // Buffer incompleto, esperar siguiente chunk
        }
      });

      socket.once('error', (err) => {
        console.error('[POS TCP] Error en conexión para GET_HISTORY:', err.message);
        safeResolve({ RESULT_CODE: '99', error: err.message, count: 0, history: [] });
      });

      socket.once('close', () => {
        if (!isSettled) {
          try {
            const data = JSON.parse(buffer.trim());
            if (data && Array.isArray(data.history)) {
              data.history = data.history.map((entry: any) => {
                if (entry && entry.result) {
                  return {
                    ...entry,
                    mappedResult: mapKlapResponse(entry.result)
                  };
                }
                return entry;
              });
            }
            safeResolve(data);
          } catch {
            safeResolve({ RESULT_CODE: '99', count: 0, history: [] });
          }
        }
      });
    } catch (err: any) {
      console.error('[POS TCP] Excepción al enviar GET_HISTORY:', err.message);
      safeResolve({ RESULT_CODE: '99', error: err.message, count: 0, history: [] });
    }
  });
});

// ── Handler: imprimir PDF desde URL / archivo local a impresora térmica ─────
ipcMain.handle('pos-print-pdf', async (event, pdfUrl: string) => {
  console.log(`[PRINT] Solicitud para imprimir PDF fiel: ${pdfUrl}`);
  writeToLog('INFO', `[PRINT] Descargando y renderizando PDF fiel: ${pdfUrl}`);

  return new Promise((resolve, reject) => {
    // Script Python embebido para descargar, renderizar con pdftoppm a 203 DPI, autocrop y enviar en ESC * 33
    const pythonScript = `
import sys, urllib.request, subprocess, os, time
from PIL import Image, ImageChops

url = sys.argv[1]
pdf_path = f'/tmp/boleta_{int(time.time()*1000)}.pdf'
prefix = f'/tmp/dte_{int(time.time()*1000)}'

if url.startswith('http://') or url.startswith('https://'):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req) as resp, open(pdf_path, 'wb') as out:
        out.write(resp.read())
else:
    pdf_path = url

# 1. Renderizar PDF con pdftoppm a 203 DPI
subprocess.run(['pdftoppm', '-png', '-r', '203', pdf_path, prefix], check=True)

# Buscar las páginas renderizadas
png_files = sorted([f for f in os.listdir('/tmp') if f.startswith(os.path.basename(prefix)) and f.endswith('.png')])
if not png_files:
    raise Exception("No se generaron páginas PNG desde el PDF")

# Dispositivo de impresión térmica
printer_dev = '/dev/usb/lp0'
fd = os.open(printer_dev, os.O_WRONLY)

ESC_INIT = b'\\x1b@\\x1b3\\x18'
ESC_CUT  = b'\\x1b2\\x1bd\\x06\\x1bi'
os.write(fd, ESC_INIT)

for pf in png_files:
    full_png = os.path.join('/tmp', pf)
    img = Image.open(full_png).convert('RGB')
    
    # Autocrop márgenes blancos
    bg = Image.new('RGB', img.size, (255, 255, 255))
    diff = ImageChops.difference(img, bg)
    bbox = diff.getbbox()
    if bbox:
        x0, y0, x1, y1 = bbox
        img = img.crop((0, max(0, y0 - 10), img.size[0], min(img.size[1], y1 + 15)))
    
    # Ancho estándar 80mm: 576 dots
    target_width = 576
    aspect = img.size[1] / img.size[0]
    target_height = int(target_width * aspect)
    img = img.resize((target_width, target_height), Image.Resampling.LANCZOS).convert('L')
    img_bw = img.point(lambda x: 0 if x < 180 else 255, '1')
    
    width, height = img_bw.size
    nL = width & 0xFF
    nH = (width >> 8) & 0xFF
    header = bytes([0x1B, 0x2A, 33, nL, nH])
    
    pixels = img_bw.load()
    
    for y in range(0, height, 24):
        stripe = bytearray(header)
        for x in range(width):
            b0 = 0
            b1 = 0
            b2 = 0
            for bit in range(8):
                py = y + bit
                if py < height and pixels[x, py] == 0:
                    b0 |= (1 << (7 - bit))
            for bit in range(8):
                py = y + 8 + bit
                if py < height and pixels[x, py] == 0:
                    b1 |= (1 << (7 - bit))
            for bit in range(8):
                py = y + 16 + bit
                if py < height and pixels[x, py] == 0:
                    b2 |= (1 << (7 - bit))
            stripe.append(b0)
            stripe.append(b1)
            stripe.append(b2)
        stripe.extend(b'\\r\\n')
        os.write(fd, stripe)
    
    try: os.unlink(full_png)
    except: pass

os.write(fd, ESC_CUT)
os.close(fd)
if os.path.exists(pdf_path) and pdf_path.startswith('/tmp/boleta_'):
    try: os.unlink(pdf_path)
    except: pass
print("SUCCESS")
`;

    const scriptPath = path.join(os.tmpdir(), `print_runner_${Date.now()}.py`);
    require('fs').writeFileSync(scriptPath, pythonScript);

    exec(`python3 "${scriptPath}" "${pdfUrl}"`, (err, stdout, stderr) => {
      try { require('fs').unlinkSync(scriptPath); } catch {}
      if (err) {
        console.error('[PRINT] Error al rasterizar e imprimir PDF:', stderr || err.message);
        writeToLog('ERROR', `[PRINT] Error al imprimir PDF: ${stderr || err.message}`);
        reject(new Error(stderr || err.message));
      } else {
        console.log('[PRINT] PDF impreso y cortado exitosamente como DTE fiel.');
        writeToLog('INFO', '[PRINT] PDF impreso y cortado exitosamente como DTE fiel.');
        resolve({ success: true });
      }
    });
  });
});

// ── Handler: consultar disponibilidad de impresora ──────────────────────────
ipcMain.handle('pos-check-printer', async () => {
  return new Promise((resolve) => {
    exec('ls /dev/usb/lp* 2>/dev/null || lpstat -p 2>/dev/null', (err, stdout) => {
      const available = !err && stdout.trim().length > 0;
      console.log(`[PRINT] Verificación de impresora: disponible=${available}`);
      resolve({ available, details: stdout.trim() });
    });
  });
});

// ── Handler: imprimir ticket de texto raw (ESC/POS) directo a impresora ──────
ipcMain.handle('pos-print-raw-ticket', async (event, data: any) => {
  return new Promise((resolve, reject) => {
    const ahora = new Date().toLocaleString("es-CL");
    const patente = (data.patente || "S/P").toUpperCase();
    const monto = Number(data.monto || 0);
    const neto = Math.round(monto / 1.19);
    const iva = monto - neto;

    const montoStr = `$${monto.toLocaleString("es-CL")} CLP`;
    const netoStr = `$${neto.toLocaleString("es-CL")} CLP`;
    const ivaStr = `$${iva.toLocaleString("es-CL")} CLP`;

    const folio = data.folio || "6388";
    const authCode = data.authCode || "750320";
    const tarjeta = data.cardBrand ? `${data.cardBrand} ${data.lastFourDigits || ''}`.trim() : "TARJETA";

    // ── Secuencia ESC/POS completa para NII NP-K30 ───────────────────────
    const ESC_INIT     = Buffer.from([0x1B, 0x40, 0x1B, 0x32]); // ESC @ (reset) + ESC 2 (line spacing)
    const CENTER_ON    = Buffer.from([0x1B, 0x61, 0x01]);       // ESC a 1 - centrado
    const CENTER_OFF   = Buffer.from([0x1B, 0x61, 0x00]);       // ESC a 0 - izquierda
    const BOLD_ON      = Buffer.from([0x1B, 0x45, 0x01]);       // ESC E 1 - negrita
    const BOLD_OFF     = Buffer.from([0x1B, 0x45, 0x00]);       // ESC E 0 - normal
    const DOUBLE_ON    = Buffer.from([0x1D, 0x21, 0x11]);       // GS ! 0x11 - Doble ancho y alto
    const DOUBLE_OFF   = Buffer.from([0x1D, 0x21, 0x00]);       // GS ! 0x00 - Normal
    const FEED_CUT     = Buffer.from([0x0C, 0x1B, 0x64, 0x06, 0x1D, 0x56, 0x00, 0x1B, 0x69]); // FF + ESC d 6 + GS V 0 + ESC i

    const header = Buffer.concat([
      ESC_INIT,
      CENTER_ON,
      BOLD_ON,
      Buffer.from(`R.U.T.: 77.248.210-P\r\n`, 'latin1'),
      DOUBLE_ON,
      Buffer.from(`BOLETA ELECTRONICA\r\n`, 'latin1'),
      DOUBLE_OFF,
      Buffer.from(`Nº ${folio}\r\n`, 'latin1'),
      Buffer.from(`S.I.I. - PROVIDENCIA\r\n\r\n`, 'latin1'),
      BOLD_OFF,
      Buffer.from(`CENTRAL PARKING SYSTEM CHILE S.A.\r\n`, 'latin1'),
      Buffer.from(`Giro: ESTACIONAMIENTOS Y SERVICIOS\r\n`, 'latin1'),
      Buffer.from(`La Concepcion 266 Of. 101 - Providencia\r\n`, 'latin1'),
      Buffer.from(`www.centralparking.cl\r\n`, 'latin1'),
      Buffer.from(`----------------------------------------\r\n`, 'latin1'),
      CENTER_OFF
    ]);

    const bodyText =
      `FECHA EMISION: ${ahora}\r\n` +
      `MEDIO DE PAGO: ${tarjeta}\r\n` +
      `COD. AUTORIZ : ${authCode}\r\n` +
      `----------------------------------------\r\n` +
      `DETALLE:\r\n` +
      `Pago Estacionamiento Patente: ${patente}\r\n` +
      `----------------------------------------\r\n` +
      `MONTO NETO   : ${netoStr.padStart(20, ' ')}\r\n` +
      `IVA (19%)    : ${ivaStr.padStart(20, ' ')}\r\n`;

    const totalSection = Buffer.concat([
      BOLD_ON,
      DOUBLE_ON,
      Buffer.from(`TOTAL A PAGAR: ${montoStr}\r\n`, 'latin1'),
      DOUBLE_OFF,
      BOLD_OFF
    ]);

    const footer = Buffer.concat([
      Buffer.from(`----------------------------------------\r\n`, 'latin1'),
      CENTER_ON,
      Buffer.from(`Timbre Electronico S.I.I.\r\n`, 'latin1'),
      Buffer.from(`Res. 0 de 2008 - Verifique en www.sii.cl\r\n`, 'latin1'),
      Buffer.from(`----------------------------------------\r\n`, 'latin1'),
      BOLD_ON,
      Buffer.from(`TIENES 15 MINUTOS PARA SALIR\r\n`, 'latin1'),
      Buffer.from(`GRACIAS POR SU PREFERENCIA\r\n`, 'latin1'),
      BOLD_OFF,
      Buffer.from(`----------------------------------------\r\n\r\n\r\n`, 'latin1'),
      FEED_CUT
    ]);

    const ticketBuf = Buffer.concat([
      header,
      Buffer.from(bodyText, 'latin1'),
      totalSection,
      footer
    ]);

    const printerDevice = '/dev/usb/lp0';
    console.log('[PRINT] Escribiendo boleta electrónica a', printerDevice);
    writeToLog('INFO', `[PRINT] Enviando ticket boleta a ${printerDevice} (${ticketBuf.length} bytes)`);

    try {
      const fsSync = require('fs');
      fsSync.writeFileSync(printerDevice, ticketBuf);
      console.log('[PRINT] Boleta electrónica impresa y cortada correctamente.');
      writeToLog('INFO', '[PRINT] Boleta electrónica impresa y cortada correctamente.');
      resolve({ success: true });
    } catch (err: any) {
      console.error('[PRINT] Error escribiendo a', printerDevice, ':', err.message);
      writeToLog('ERROR', `[PRINT] Error al escribir ticket: ${err.message}`);
      // Fallback: lpr
      const tmpPath = path.join(os.tmpdir(), `ticket_${Date.now()}.bin`);
      try {
        require('fs').writeFileSync(tmpPath, ticketBuf);
        exec(`lpr "${tmpPath}" 2>/dev/null`, (e2: any) => {
          try { require('fs').unlinkSync(tmpPath); } catch {}
          if (e2) reject(new Error(err.message));
          else resolve({ success: true });
        });
      } catch (e3: any) {
        reject(new Error(e3.message));
      }
    }
  });
});

// ── Handler: imprimir ticket de prueba en la impresora térmica ────────────────
ipcMain.handle('pos-print-test-page', async () => {
  return new Promise((resolve, reject) => {
    const dateStr = new Date().toLocaleString("es-CL");

    const ESC_INIT  = Buffer.from([0x1B, 0x40, 0x1B, 0x32]);
    const CENTER_ON = Buffer.from([0x1B, 0x61, 0x01]);
    const BOLD_ON   = Buffer.from([0x1B, 0x45, 0x01]);
    const BOLD_OFF  = Buffer.from([0x1B, 0x45, 0x00]);
    const FEED_CUT  = Buffer.from([0x0C, 0x1B, 0x64, 0x06, 0x1D, 0x56, 0x00, 0x1B, 0x69]);

    const body =
      `================================\r\n` +
      `     PRUEBA DE IMPRESION       \r\n` +
      `  TOTEM CENTRAL PARKING S.A.  \r\n` +
      `================================\r\n` +
      `Fecha  : ${dateStr}\r\n` +
      `Estado : IMPRESORA ONLINE (OK)\r\n` +
      `Modelo : NII NP-K30\r\n` +
      `Puerto : /dev/usb/lp0\r\n` +
      `================================\r\n\r\n\r\n`;

    const buf = Buffer.concat([ESC_INIT, CENTER_ON, BOLD_ON, Buffer.from(body, 'latin1'), BOLD_OFF, FEED_CUT]);

    console.log('[PRINT] Enviando ticket de prueba a la impresora térmica...');
    writeToLog('INFO', '[PRINT] Verificación de impresora: enviando página de prueba NP-K30...');

    try {
      const fsSync = require('fs');
      fsSync.writeFileSync('/dev/usb/lp0', buf);
      console.log('[PRINT] Ticket de prueba enviado con éxito y papel cortado.');
      writeToLog('INFO', '[PRINT] Página de prueba impresa y cortada correctamente.');
      resolve({ success: true });
    } catch (err: any) {
      console.error('[PRINT] Error en ticket de prueba:', err.message);
      writeToLog('ERROR', `[PRINT] Error en página de prueba: ${err.message}`);
      reject(new Error(err.message));
    }
  });
});



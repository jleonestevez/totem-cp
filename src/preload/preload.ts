import { contextBridge, ipcRenderer } from 'electron';

// Exponer APIs de forma segura al proceso de Renderizado (Renderer)
contextBridge.exposeInMainWorld('electronAPI', {
  // Controles de ventana
  window: {
    minimize: () => ipcRenderer.invoke('window-minimize'),
    maximize: () => ipcRenderer.invoke('window-maximize'),
    close: () => ipcRenderer.invoke('window-close'),
    isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
    setKiosk: (enabled: boolean) => ipcRenderer.invoke('window-set-kiosk', enabled),
    isKiosk: () => ipcRenderer.invoke('window-is-kiosk'),
    onStateChanged: (callback: (state: { isMaximized: boolean }) => void) => {
      const listener = (_event: any, state: { isMaximized: boolean }) => callback(state);
      ipcRenderer.on('window-state-changed', listener);
      return () => {
        ipcRenderer.removeListener('window-state-changed', listener);
      };
    }
  },

  // Monitoreo del sistema
  system: {
    getMetrics: () => ipcRenderer.invoke('sys-get-metrics'),
    getLogPath: () => ipcRenderer.invoke('sys-get-log-path')
  },

  // Explorador de archivos
  fileSystem: {
    getHomeDir: () => ipcRenderer.invoke('fs-get-home-dir'),
    listDir: (dirPath: string) => ipcRenderer.invoke('fs-list-dir', dirPath)
  },

  // Dictado por voz
  voice: {
    transcribe: (base64Audio: string) => ipcRenderer.invoke('voice-transcribe', base64Audio),
    start: () => ipcRenderer.invoke('voice-transcribe-start'),
    stop: () => ipcRenderer.invoke('voice-transcribe-stop'),
    sendChunk: (arrayBuffer: ArrayBuffer) => ipcRenderer.send('voice-transcribe-chunk', arrayBuffer),
    onResult: (callback: (data: { text: string; isFinal: boolean }) => void) => {
      const listener = (_event: any, data: { text: string; isFinal: boolean }) => callback(data);
      ipcRenderer.on('voice-transcribe-result', listener);
      return () => {
        ipcRenderer.removeListener('voice-transcribe-result', listener);
      };
    },
    onError: (callback: (data: { message: string }) => void) => {
      const listener = (_event: any, data: { message: string }) => callback(data);
      ipcRenderer.on('voice-transcribe-error', listener);
      return () => {
        ipcRenderer.removeListener('voice-transcribe-error', listener);
      };
    }
  },

  // Autenticación nativa para evitar CORS/SSL
  auth: {
    login: (data: any) => ipcRenderer.invoke('auth-login', data)
  },

  // Teclado en pantalla (OSK / Squeekboard en Linux/Raspberry Pi)
  keyboard: {
    show: () => ipcRenderer.invoke('keyboard-show'),
    hide: () => ipcRenderer.invoke('keyboard-hide'),
  },

  // Solicitudes API genéricas nativas
  api: {
    request: (config: any) => ipcRenderer.invoke('api-request', config)
  },

  // Logger de depuración a terminal
  logger: {
    log: (message: string) => ipcRenderer.send('app-log', message),
    error: (message: string) => ipcRenderer.send('app-error', message)
  },

  // Terminal POS PAX IM30 / Transbank POS Integrado
  pos: {
    /** Devuelve todos los puertos seriales detectados */
    getDevices: () => ipcRenderer.invoke('pos-get-devices'),

    /** Devuelve solo los terminales POS identificados como PAX */
    getPosDevices: () => ipcRenderer.invoke('pos-get-pos-devices'),

    /** Auto-detecta puerto y baud rate del POS */
    autoDetect: () => ipcRenderer.invoke('pos-auto-detect'),

    /** Envía un POLL al puerto indicado para verificar conexión */
    poll: (path: string) => ipcRenderer.invoke('pos-poll', path),

    /** Inicia una transacción de venta (no bloqueante — resultado llega por onTransactionUpdate) */
    startCharge: (amount: number, reference?: string) =>
      ipcRenderer.invoke('pos-start-charge', amount, reference),

    /** Cancela la transacción activa */
    cancelTransaction: () => ipcRenderer.invoke('pos-cancel-transaction'),

    /** Consulta el estado actual de la transacción */
    getTransactionStatus: () => ipcRenderer.invoke('pos-get-transaction-status'),

    /** Consulta el historial de transacciones en el terminal POS Bridge */
    getHistory: () => ipcRenderer.invoke('pos-get-history'),

    /** Suscribe a actualizaciones de la transacción en curso */
    onTransactionUpdate: (callback: (data: {
      status: 'initiated' | 'sent' | 'waiting' | 'approved' | 'rejected' | 'timeout' | 'error' | 'cancelled';
      transactionId?: string;
      result?: Record<string, unknown>;
      message?: string;
    }) => void) => {
      const listener = (_event: any, data: any) => callback(data);
      ipcRenderer.on('pos:transactionUpdate', listener);
      return () => {
        ipcRenderer.removeListener('pos:transactionUpdate', listener);
      };
    },

    /** Suscribe a mensajes intermedios del terminal (0900) — solo informativos */
    onIntermediateMessage: (callback: (data: { message: string }) => void) => {
      const listener = (_event: any, data: any) => callback(data);
      ipcRenderer.on('pos:intermediateMessage', listener);
      return () => {
        ipcRenderer.removeListener('pos:intermediateMessage', listener);
      };
    },

    /** Imprime un archivo PDF desde una URL */
    printPdf: (pdfUrl: string) => ipcRenderer.invoke('pos-print-pdf', pdfUrl),

    /** Consulta si hay una impresora térmica disponible */
    checkPrinter: () => ipcRenderer.invoke('pos-check-printer'),

    /** Imprime un ticket de prueba en la impresora térmica */
    printTestPage: () => ipcRenderer.invoke('pos-print-test-page'),

    /** Imprime un ticket de datos locales en formato ESC/POS directo a /dev/usb/lp0 */
    printRawTicket: (data: any) => ipcRenderer.invoke('pos-print-raw-ticket', data),
  }
});

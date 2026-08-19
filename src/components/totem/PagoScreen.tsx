import { useEffect, useRef, useState, useCallback } from "react";
import {
  CreditCard,
  CheckCircle2,
  XCircle,
  WifiOff,
  Loader2,
  Clock,
  RefreshCw,
  X,
} from "lucide-react";
import { formatCLP } from "@/lib/tarifa";

// ─── Tipos ────────────────────────────────────────────────────────────────────

type TxStatus =
  | "idle"
  | "connecting"
  | "initiated"
  | "sent"
  | "waiting"
  | "approved"
  | "rejected"
  | "timeout"
  | "error"
  | "cancelled"
  | "disconnected";

export type PosResult = {
  responseCode?: string;
  message?: string;
  authorizationCode?: string;
  commerceCode?: string;
  terminalId?: string;
  ticketNumber?: string;
  amount?: number;
  lastFourDigits?: string;
  cardType?: string;
  cardBrand?: string;
  operationNumber?: string;
  accountingDate?: string;
  realDate?: string;
  realTime?: string;
  [key: string]: unknown;
};

type Props = {
  monto: number;
  paymentId: number;
  patente: string;
  onSuccess: (posResult: PosResult) => void;
  onReject?: (posResult?: PosResult) => void;
  onCancel: () => void;
};

// ─── Constante de tiempo máximo de espera (segundos) ─────────────────────────
const MAX_WAIT_S = 90;

// ─── Mensajes por estado ─────────────────────────────────────────────────────
const STATUS_LABELS: Record<string, string> = {
  idle: "Preparando…",
  connecting: "Conectando con el terminal…",
  initiated: "Transacción iniciada",
  sent: "Enviando solicitud al banco…",
  waiting: "Esperando respuesta del terminal",
  approved: "¡Pago aprobado!",
  rejected: "Pago rechazado",
  timeout: "Tiempo de espera agotado",
  error: "Error en el terminal",
  cancelled: "Transacción cancelada",
  disconnected: "Terminal no conectado",
};

// ─── Componente ───────────────────────────────────────────────────────────────

export const PagoScreen = ({ monto, paymentId: _paymentId, patente, onSuccess, onReject, onCancel }: Props) => {
  const [status, setStatus] = useState<TxStatus>("idle");
  const [posResult, setPosResult] = useState<PosResult | null>(null);
  const [terminalMsg, setTerminalMsg] = useState<string>("");
  const [elapsed, setElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const unsubTxRef = useRef<(() => void) | null>(null);
  const unsubIntRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(false);
  const rejectedReportedRef = useRef(false);

  // ─── Limpiar suscripciones y timers ───────────────────────────────────────
  const cleanup = useCallback(() => {
    if (unsubTxRef.current) { unsubTxRef.current(); unsubTxRef.current = null; }
    if (unsubIntRef.current) { unsubIntRef.current(); unsubIntRef.current = null; }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  }, []);

  // ─── Iniciar la transacción POS ───────────────────────────────────────────
  const startPosCharge = useCallback(async () => {
    const api = (window as any).electronAPI?.pos;

    setStatus("connecting");
    setElapsed(0);
    setTerminalMsg("");
    setErrorMsg("");
    setPosResult(null);
    rejectedReportedRef.current = false;

    // ── Si el namespace pos no existe en electronAPI → POS desconectado ──────
    if (!api?.startCharge) {
      setStatus("disconnected");
      setErrorMsg("La interfaz del terminal POS no está disponible.");
      if (!rejectedReportedRef.current) {
        rejectedReportedRef.current = true;
        onReject?.();
      }
      return;
    }

    // Suscribir a actualizaciones antes de iniciar
    unsubTxRef.current = api.onTransactionUpdate((data: any) => {
      const s: TxStatus = data.status ?? "error";
      setStatus(s);

      if (data.result) setPosResult(data.result as PosResult);
      if (data.message) setErrorMsg(data.message);

      // Estado terminal → detener contador
      if (["approved", "rejected", "timeout", "error", "cancelled"].includes(s)) {
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      }

      if (s === "approved" && data.result) {
        setTimeout(() => onSuccess(data.result as PosResult), 1800);
      } else if (["rejected", "timeout", "error", "cancelled"].includes(s)) {
        if (!rejectedReportedRef.current) {
          rejectedReportedRef.current = true;
          onReject?.(data.result as PosResult);
        }
      }
    });

    // Suscribir a mensajes intermedios del terminal (0900)
    if (api.onIntermediateMessage) {
      unsubIntRef.current = api.onIntermediateMessage((data: any) => {
        setTerminalMsg(data.message || "");
      });
    }

    // Iniciar contador visual
    timerRef.current = setInterval(() => {
      setElapsed((p) => p + 1);
    }, 1000);

    try {
      await api.startCharge(monto, `TOTEM-${patente}-${Date.now()}`);
      setStatus("initiated");
    } catch (err: any) {
      console.error("[POS] Error al iniciar cargo:", err);
      if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }

      // Detectar error de "terminal no encontrado"
      const msg: string = err?.message || "";
      if (msg.toLowerCase().includes("no encontrado") || msg.toLowerCase().includes("not found")) {
        setStatus("disconnected");
        setErrorMsg("Terminal POS no encontrado. Verifica la conexión USB.");
      } else {
        setStatus("error");
        setErrorMsg(msg || "No se pudo iniciar la transacción.");
      }

      if (!rejectedReportedRef.current) {
        rejectedReportedRef.current = true;
        onReject?.();
      }
    }
  }, [monto, patente, onSuccess, onReject]);

  // ─── Cancelar la transacción ──────────────────────────────────────────────
  const handleCancel = useCallback(async () => {
    const api = (window as any).electronAPI?.pos;
    cleanup();
    try {
      if (api?.cancelTransaction) await api.cancelTransaction();
    } catch {}
    onCancel();
  }, [cleanup, onCancel]);

  // ─── Reintentar (vuelve al paso anterior) ──────────────────────────────────
  const handleRetry = useCallback(async () => {
    const api = (window as any).electronAPI?.pos;
    cleanup();
    try {
      if (api?.cancelTransaction) await api.cancelTransaction();
    } catch {}
    onCancel();
  }, [cleanup, onCancel]);

  // ─── Montar: lanzar carga automáticamente ─────────────────────────────────
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    startPosCharge();
    return () => cleanup();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Estados derivados ────────────────────────────────────────────────────
  const isDisconnected = status === "disconnected";
  const progressPct = status === "approved" ? 100 : Math.min((elapsed / MAX_WAIT_S) * 100, 99);
  const isTerminal = ["approved", "rejected", "timeout", "error", "cancelled", "disconnected"].includes(status);
  const isFailed = ["rejected", "timeout", "error"].includes(status);
  const isActive = ["connecting", "initiated", "sent", "waiting"].includes(status);

  // ─── Stroke del anillo SVG ────────────────────────────────────────────────
  const R = 54;
  const circumference = 2 * Math.PI * R;
  const strokeDashoffset = circumference * (1 - progressPct / 100);

  // ─── Estado: Terminal desconectado ────────────────────────────────────────
  if (isDisconnected) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-8 space-y-6 min-h-[420px]">
        {/* Ícono de desconexión */}
        <div className="relative">
          <div className="h-32 w-32 rounded-full bg-amber-500/10 border-2 border-amber-500/30 flex items-center justify-center">
            <WifiOff className="h-14 w-14 text-amber-400" />
          </div>
          <div className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-red-500 border-2 border-zinc-950 animate-pulse" />
        </div>

        {/* Texto */}
        <div className="space-y-2 max-w-sm">
          <h2 className="text-2xl font-black text-amber-400 tracking-tight">
            Terminal no conectado
          </h2>
          <p className="text-white/50 text-sm leading-relaxed">
            {errorMsg || "No se detectó ningún terminal POS. Verifica que el dispositivo PAX IM30 esté encendido y conectado por USB."}
          </p>
        </div>

        {/* Detalle técnico */}
        <div className="w-full bg-amber-500/5 border border-amber-500/20 rounded-xl px-4 py-3 text-left">
          <div className="text-[10px] uppercase tracking-widest text-amber-400/60 mb-2 font-bold">
            Pasos para resolver
          </div>
          <ol className="space-y-1.5 text-xs text-white/50 list-decimal list-inside">
            <li>Verifica que el cable USB del POS esté conectado</li>
            <li>Asegúrate de que el terminal PAX IM30 esté encendido</li>
            <li>Confirma que la app Transbank esté activa en el POS</li>
            <li>Presiona «Reintentar» para volver a detectar el terminal</li>
          </ol>
        </div>

        {/* Acciones */}
        <div className="w-full flex flex-col gap-3">
          <button
            onClick={handleRetry}
            className="w-full py-3.5 rounded-xl bg-primary text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-primary/90 active:scale-[0.99] transition-all shadow-[var(--shadow-yellow)]"
          >
            <RefreshCw className="h-4 w-4" />
            Reintentar conexión
          </button>
          <button
            onClick={handleCancel}
            className="w-full py-3 rounded-xl bg-transparent border border-white/15 text-white/60 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/5 hover:text-white transition-all"
          >
            <X className="h-4 w-4" />
            Volver al resumen
          </button>
        </div>
      </div>
    );
  }

  // ─── Estado: Proceso normal / resultado ──────────────────────────────────
  return (
    <div className="flex flex-col items-center justify-center text-center py-6 space-y-6 min-h-[420px]">

      {/* ── Anillo de progreso ── */}
      <div className="relative flex items-center justify-center">
        <svg width="136" height="136" className="-rotate-90">
          <circle cx="68" cy="68" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
          <circle
            cx="68" cy="68" r={R}
            fill="none"
            stroke={status === "approved" ? "hsl(var(--primary))" : isFailed ? "#ef4444" : "hsl(var(--primary))"}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-1000 ease-linear"
          />
        </svg>

        {/* Ícono central */}
        <div className="absolute inset-0 flex items-center justify-center">
          {status === "approved" ? (
            <CheckCircle2 className="h-14 w-14 text-primary animate-in zoom-in duration-300" />
          ) : isFailed ? (
            <XCircle className="h-14 w-14 text-red-400 animate-in zoom-in duration-300" />
          ) : (
            <div className="flex flex-col items-center gap-1">
              <CreditCard className={`h-10 w-10 ${isActive ? "text-primary" : "text-white/40"}`} />
              {isActive && (
                <span className="text-xs font-mono text-primary/80">{elapsed}s</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Título y subtítulo ── */}
      <div className="space-y-2">
        <h2 className={`text-2xl md:text-3xl font-black tracking-tight ${
          status === "approved" ? "text-primary" : isFailed ? "text-red-400" : "text-white"
        }`}>
          {STATUS_LABELS[status] || "Procesando…"}
        </h2>
        <p className="text-white/50 text-sm">
          {status === "approved"
            ? `${formatCLP(monto)} cobrado correctamente`
            : isFailed
            ? (errorMsg || "Por favor, intenta de nuevo.")
            : `No retires la tarjeta · ${formatCLP(monto)}`}
        </p>
      </div>

      {/* ── Mensaje intermedio del terminal (0900) ── */}
      {isActive && terminalMsg && (
        <div className="flex items-center gap-2.5 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white/80 font-medium">
          <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
          {terminalMsg}
        </div>
      )}

      {/* ── Datos de la transacción aprobada ── */}
      {status === "approved" && posResult && (
        <div className="w-full bg-white/5 border border-primary/20 rounded-2xl p-4 text-left space-y-2">
          <div className="text-[10px] uppercase tracking-widest text-primary/70 mb-3 font-bold">
            Datos de la transacción
          </div>
          {posResult.cardBrand && (
            <TxRow label="Tarjeta" value={`${posResult.cardBrand} ${posResult.cardType || ""}`.trim()} />
          )}
          {posResult.lastFourDigits && (
            <TxRow label="Número" value={posResult.lastFourDigits} />
          )}
          {posResult.authorizationCode && (
            <TxRow label="Autorización" value={posResult.authorizationCode} />
          )}
          {posResult.ticketNumber && (
            <TxRow label="Boleta" value={posResult.ticketNumber} />
          )}
        </div>
      )}

      {/* ── Barra de acciones ── */}
      <div className="w-full flex flex-col gap-3 pt-2">
        {isFailed && (
          <button
            onClick={handleRetry}
            className="w-full py-3.5 rounded-xl bg-primary text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-primary/90 active:scale-[0.99] transition-all shadow-[var(--shadow-yellow)]"
          >
            <RefreshCw className="h-4 w-4" />
            Reintentar pago
          </button>
        )}
        {!isTerminal && (
          <div className="flex items-center gap-2 text-white/40 text-xs justify-center">
            <Clock className="h-3.5 w-3.5" />
            <span>Tiempo restante: {Math.max(0, MAX_WAIT_S - elapsed)}s</span>
          </div>
        )}
        {(isActive || isFailed) && (
          <button
            onClick={handleCancel}
            className="w-full py-3 rounded-xl bg-transparent border border-white/15 text-white/60 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/5 hover:text-white transition-all"
          >
            <X className="h-4 w-4" />
            {isFailed ? "Volver al resumen" : "Cancelar transacción"}
          </button>
        )}
      </div>
    </div>
  );
};

// ─── Fila de datos de transacción ─────────────────────────────────────────────
const TxRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between items-center text-sm">
    <span className="text-white/50">{label}</span>
    <span className="font-mono font-bold text-white">{value}</span>
  </div>
);

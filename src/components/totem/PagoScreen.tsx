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
import { checkPosHistory } from "@/lib/posHistory";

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
  codeKlap?: string;
  rawLastFourDigits?: string;
  raw?: Record<string, any>;
  accountingDate?: string;
  realDate?: string;
  realTime?: string;
  [key: string]: unknown;
};

type Props = {
  monto: number;
  paymentId: number;
  patente: string;
  initialPartnerCode?: string;
  onSuccess: (posResult: PosResult) => void;
  onReject?: (posResult?: PosResult) => void;
  onCancel: () => void;
  onPartnerCodeGenerated?: (code: string) => void;
};

// ─── Constante de tiempo máximo de espera (segundos) ─────────────────────────
const MAX_WAIT_S = 90;

// ─── Mensajes por estado ─────────────────────────────────────────────────────
const STATUS_LABELS: Record<string, string> = {
  idle: "Preparando…",
  connecting: "Conectando con el terminal POS…",
  initiated: "Iniciando cobro…",
  sent: "Sigue las instrucciones en el terminal POS",
  waiting: "Procesando pago en el terminal…",
  approved: "¡Pago aprobado!",
  rejected: "Pago rechazado",
  timeout: "Tiempo de espera agotado",
  error: "Error en el terminal",
  cancelled: "Transacción cancelada",
  disconnected: "Terminal no conectado",
};

// ─── Componente ───────────────────────────────────────────────────────────────

export const PagoScreen = ({
  monto,
  paymentId: _paymentId,
  patente,
  initialPartnerCode,
  onSuccess,
  onReject,
  onCancel,
  onPartnerCodeGenerated,
}: Props) => {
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
  const lastPartnerCodeRef = useRef<string>(initialPartnerCode || "");
  const [isCheckingHistory, setIsCheckingHistory] = useState(false);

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
      console.log("[PagoScreen POS] Actualización de transacción recibida:", data);
      const s: TxStatus = data.status ?? "error";
      setStatus(s);

      if (data.result) {
        console.log("[PagoScreen POS] Resultado detallado del POS (data.result):", data.result);
        setPosResult(data.result as PosResult);
      }
      if (data.message) {
        console.warn("[PagoScreen POS] Mensaje del POS/Bridge:", data.message);
        setErrorMsg(data.message);
      }

      // Estado terminal → detener contador
      if (["approved", "rejected", "timeout", "error", "cancelled"].includes(s)) {
        if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
      }

      if (s === "approved" && data.result) {
        console.log("[PagoScreen POS] ✅ Pago aprobado en UI con resultado:", data.result);
        setTimeout(() => onSuccess(data.result as PosResult), 1800);
      } else if (["rejected", "timeout", "error", "cancelled"].includes(s)) {
        console.warn(`[PagoScreen POS] ⚠️ Transacción en estado terminal '${s}':`, data);
        if (!rejectedReportedRef.current) {
          rejectedReportedRef.current = true;
          onReject?.(data.result as PosResult);
        }
        // En cancelación explícita del POS, retornar al paso anterior automáticamente tras 2s
        if (s === "cancelled") {
          setTimeout(() => {
            onCancel();
          }, 2000);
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
      setElapsed((p) => {
        const next = p + 1;
        if (next >= MAX_WAIT_S) {
          if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
          handleCancel();
          return MAX_WAIT_S;
        }
        return next;
      });
    }, 1000);

    const partnerCode = `TOTEM-${patente}-${Date.now()}`;
    lastPartnerCodeRef.current = partnerCode;
    onPartnerCodeGenerated?.(partnerCode);
    console.log(`[PagoScreen POS] Iniciando cobro con PARTNER_CODE: ${partnerCode}`);

    try {
      await api.startCharge(monto, partnerCode);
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
      // No reportar onReject() al backend si es una falla de conexión o inicio del terminal,
      // para permitir al usuario reconectar el POS y reintentar sin quemar el pago.
    }
  }, [monto, patente, onSuccess, onReject, onPartnerCodeGenerated]);

  // ─── Cancelar la transacción ──────────────────────────────────────────────
  const handleCancel = useCallback(async () => {
    const api = (window as any).electronAPI?.pos;
    cleanup();
    try {
      if (api?.cancelTransaction) await api.cancelTransaction();
    } catch {}
    onCancel();
  }, [cleanup, onCancel]);

  // ─── Reintentar pago con validación de historial previo (GET_HISTORY) ─────
  const handleRetry = useCallback(async () => {
    const previousCode = lastPartnerCodeRef.current;
    console.log(`[PagoScreen POS] Acción de reintento iniciada. Verificando historial para partnerCode="${previousCode}" patente="${patente}"...`);

    setIsCheckingHistory(true);
    setTerminalMsg("Consultando historial en terminal POS...");

    const check = await checkPosHistory(previousCode, patente);

    if (check.status === "approved" && check.posResult) {
      console.log("[PagoScreen POS] ✅ Pago previo asociado con ÉXITO encontrado en historial. Recuperando resultado...", check.posResult);
      cleanup();
      setStatus("approved");
      setPosResult(check.posResult);
      setTerminalMsg("Pago aprobado recuperado exitosamente.");
      setIsCheckingHistory(false);

      setTimeout(() => {
        onSuccess(check.posResult!);
      }, 1500);
      return;
    }

    if (check.status === "cancelled") {
      console.log("[PagoScreen POS] Transacción figura como 'cancelled' en historial. Siguiendo flujo normal...");
    } else {
      console.log(`[PagoScreen POS] Estado en historial: ${check.status}. Siguiendo flujo normal...`);
    }

    setIsCheckingHistory(false);
    cleanup();

    // Flujo normal: reiniciar cobro con nuevo partner_code en el POS
    const api = (window as any).electronAPI?.pos;
    try {
      if (api?.cancelTransaction) await api.cancelTransaction();
    } catch {}

    startPosCharge();
  }, [cleanup, patente, onSuccess, startPosCharge]);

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
        <p className="text-white/70 text-base md:text-lg font-medium">
          {status === "approved"
            ? `${formatCLP(monto)} cobrado correctamente`
            : isFailed
            ? (errorMsg || "Por favor, intenta de nuevo.")
            : `Acerca, inserta o desliza tu tarjeta en el terminal`}
        </p>
      </div>

      {/* ── Instrucciones visuales durante el cobro ── */}
      {isActive && (
        <div className="w-full max-w-lg bg-zinc-900/90 border border-white/15 rounded-2xl p-5 text-center space-y-4 shadow-xl">
          <div className="flex items-center justify-between px-2 text-sm border-b border-white/10 pb-3">
            <span className="text-white/60 font-medium">Monto a pagar:</span>
            <span className="text-primary font-black text-2xl">{formatCLP(monto)}</span>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-white/5 border border-white/5 rounded-xl p-3 flex flex-col items-center gap-2">
              <span className="text-2xl">💳</span>
              <span className="text-xs text-white/90 font-bold leading-tight">
                1. Acerca o inserta tu tarjeta
              </span>
            </div>
            <div className="bg-white/5 border border-white/5 rounded-xl p-3 flex flex-col items-center gap-2">
              <span className="text-2xl">🔢</span>
              <span className="text-xs text-white/90 font-bold leading-tight">
                2. Digita tu clave PIN si la solicita
              </span>
            </div>
            <div className="bg-white/5 border border-white/5 rounded-xl p-3 flex flex-col items-center gap-2">
              <span className="text-2xl">✅</span>
              <span className="text-xs text-white/90 font-bold leading-tight">
                3. Espera la confirmación en pantalla
              </span>
            </div>
          </div>

          {terminalMsg ? (
            <div className="flex items-center justify-center gap-2.5 bg-primary/10 border border-primary/25 rounded-xl px-4 py-2.5 text-sm text-primary font-bold animate-pulse">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{terminalMsg}</span>
            </div>
          ) : (
            <div className="text-xs text-white/40 flex items-center justify-center gap-1.5 font-medium">
              <span>⚠️ No retires tu tarjeta hasta que el terminal lo indique</span>
            </div>
          )}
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
            disabled={isCheckingHistory}
            className="w-full py-3.5 rounded-xl bg-primary text-black font-bold text-sm flex items-center justify-center gap-2 hover:bg-primary/90 active:scale-[0.99] transition-all shadow-[var(--shadow-yellow)] disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isCheckingHistory ? "animate-spin" : ""}`} />
            {isCheckingHistory ? "Verificando en terminal..." : "Reintentar pago"}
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
            disabled={isCheckingHistory}
            className="w-full py-3 rounded-xl bg-transparent border border-white/15 text-white/60 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-white/5 hover:text-white transition-all disabled:opacity-40"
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

import { useState, useEffect, useRef } from "react";
import { TotemShell } from "@/components/totem/TotemShell";
import { HomeScreen, FlowOption } from "@/components/totem/HomeScreen";
import { QrScanScreen } from "@/components/totem/QrScanScreen";
import { VozPatenteScreen } from "@/components/totem/VozPatenteScreen";
import { PatenteKeypad } from "@/components/totem/PatenteKeypad";
import { ResumenEstadia } from "@/components/totem/ResumenEstadia";
import { PagoScreen, PosResult } from "@/components/totem/PagoScreen";
import { Boleta } from "@/components/totem/Boleta";
import { findByPatente, Vehicle } from "@/data/vehicles";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/hooks/use-toast";
import { checkPosHistory } from "@/lib/posHistory";
import { useBarcodeScanner } from "@/lib/scanner";
import { playSectionAudio, stopSectionAudio } from "@/lib/sectionAudio";

type Step = "home" | "qr" | "patente" | "voz" | "resumen" | "pago" | "boleta";

const Index = () => {
  const { apiFetch } = useAuth();
  const [step, setStep] = useState<Step>("home");
  const [lang, setLang] = useState<"es" | "en">("es");
  const [patente, setPatente] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [paymentData, setPaymentData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifyingHistory, setIsVerifyingHistory] = useState(false);
  const lastPartnerCodeRef = useRef<string>("");
  const autoClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pago, setPago] = useState<{
    minutos: number;
    monto: number;
    metodo: string;
    posResult?: PosResult;
    ticketUrl?: string | null;
    folio?: string | null;
  } | null>(null);

  // ── Audio de bienvenida por sección (voz se coordina en VozPatenteScreen) ──
  useEffect(() => {
    if (step === "voz") return;
    playSectionAudio(step);
    return () => {
      stopSectionAudio();
    };
  }, [step]);

  // ── Temporizador para que los mensajes de error duren 10 segundos en pantalla ──
  useEffect(() => {
    if (error && (step === "home" || step === "qr" || step === "patente" || step === "voz")) {
      if (autoClearRef.current) clearTimeout(autoClearRef.current);
      autoClearRef.current = setTimeout(() => {
        setError(null);
      }, 10000);
    }
    return () => {
      if (autoClearRef.current) clearTimeout(autoClearRef.current);
    };
  }, [error, step]);

  // ── Temporizador de inactividad global (30s) excepto en inicio y pantalla de pago ───
  useEffect(() => {
    if (step === "pago" || step === "home") return;

    const INACTIVITY_TIMEOUT = 30_000; // 30 segundos
    let inactivityTimer: ReturnType<typeof setTimeout>;

    const resetInactivityTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        console.log("[Totem] Retornando al inicio por inactividad");
        reset();
      }, INACTIVITY_TIMEOUT);
    };

    resetInactivityTimer();

    const events = ["mousedown", "mousemove", "touchstart", "keydown", "click"];
    events.forEach((evt) => window.addEventListener(evt, resetInactivityTimer, { passive: true }));

    return () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      events.forEach((evt) => window.removeEventListener(evt, resetInactivityTimer));
    };
  }, [step, patente, error]);

  // ── Detección de lectura de código QR / código de barras (USB HID) ─────────
  useBarcodeScanner({
    onScan: (scannedPatent, raw) => {
      console.log(`[QR Scanner] Lectura detectada: "${raw}" -> Patente: "${scannedPatent}"`);
      setPatente(scannedPatent);
      setError(null);
      if (step === "home") {
        setStep("qr");
      }
      handleBuscar(scannedPatent, "qr");
      toast({
        title: "Lectura de QR Exitosa",
        description: `Consultando patente: ${scannedPatent}`,
      });
    },
    onKeyPress: (char) => {
      if (step === "patente") {
        setPatente((prev) => (prev.length < 6 ? prev + char : prev));
      }
    },
    onBackspace: () => {
      if (step === "patente") {
        setPatente((prev) => prev.slice(0, -1));
      }
    },
    onEnter: () => {
      if ((step === "patente" || step === "voz") && patente.length >= 4) {
        handleBuscar();
      }
    },
    enabled: true,
  });

  // ── Consultar patente ──────────────────────────────────────────────────────
  const handleBuscar = async (
    patenteOverride?: string,
    fallbackStep?: "qr" | "patente" | "voz"
  ) => {
    const targetPatent = (patenteOverride ?? patente).trim();
    const errorStep =
      fallbackStep ?? (step === "qr" || step === "voz" || step === "patente" ? step : "patente");
    if (!targetPatent) {
      setError("Por favor, ingresa una patente.");
      return;
    }

    setIsLoading(true);
    setError(null);
    // Limpieza preventiva de memoria antes de cada cálculo
    setPaymentData(null);
    setPago(null);
    setVehicle(null);

    try {
      const baseUrl = import.meta.env.VITE_API_URL || "https://www.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/operation/cpm/totem_especial/calculate_payment`;

      const response = await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patent: targetPatent.replace(/[\s-]/g, "").toLowerCase(),
          level: "todos"
        }),
      });

      const data = await response.json();

      if (response.status === 200 && data.success) {
        const vLocal = findByPatente(targetPatent);
        const apiMinutos = data.data?.minutos || 0;
        const ingresoCalculado = new Date(Date.now() - apiMinutos * 60_000);

        const v: Vehicle = vLocal || {
          patente: targetPatent.toUpperCase(),
          marca: "Vehículo",
          modelo: "General",
          color: "Gris",
          ingreso: ingresoCalculado,
          ubicacion: "N2 - A12"
        };

        setVehicle(v);
        setPaymentData(data.data);
        setStep("resumen");
      } else {
        setError(data.message || "No se pudo calcular el pago para la patente especificada.");
        setStep(errorStep);
      }
    } catch (err: any) {
      console.error("Error al calcular pago:", err);
      setError("Error de red al consultar la patente. Por favor, reintenta.");
      setStep(errorStep);
    } finally {
      setIsLoading(false);
    }
  };

  // ── Confirmar / Rechazar pago en el backend ──────────────────────────────
  const handleConfirmPayment = async (
    posResult?: PosResult,
    status: "Confirmado" | "Rechazado" = "Confirmado"
  ): Promise<{ ticketUrl: string | null; folio: string | null } | null> => {
    try {
      const baseUrl = import.meta.env.VITE_API_URL || "https://www.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/operation/cpm/totem_especial/confirm_payment`;

      // Formatear medio_pago (ej: "Debito Mastercard" o según tipo y marca)
      const rawCardType = posResult?.cardType || (posResult?.raw as any)?.CARD_TYPE || "";
      const rawCardBrand = posResult?.cardBrand || (posResult?.raw as any)?.CARD_BRAND || "";
      const medioPagoFormateado = [rawCardType, rawCardBrand].filter(Boolean).join(" ").trim() || (posResult?.cardType?.toUpperCase() ?? "TARJETA");

      const authorizationCodeVal = posResult?.authorizationCode || (posResult?.raw as any)?.AUTH_CODE || "";
      const nroOperationVal = posResult?.operationNumber || (posResult?.raw as any)?.PARTNER_CODE || "";
      const codeKlapVal = posResult?.codeKlap || posResult?.ticketNumber || (posResult?.raw as any)?.MC_CODE || "";
      const lastFourDigitsVal = posResult?.rawLastFourDigits || (posResult?.raw as any)?.LAST_4_DIGITS || (posResult?.lastFourDigits ? posResult.lastFourDigits.replace(/\D/g, "") : "");

      // Construir pay_info a partir del resultado POS
      const payInfo = {
        TOTAL: String(posResult?.amount ?? paymentData?.monto ?? 0),
        BOLETA: {
          numero: posResult?.ticketNumber ?? "",
          operacion: posResult?.operationNumber ?? "",
        },
        ESTADO: status === "Confirmado" ? "APROBADO" : "RECHAZADO",
        PROPINA: "0",
        MEDIO_PAGO: posResult?.cardType?.toUpperCase() ?? "TARJETA",
        MENSAJE_VISOR: posResult?.message ?? (status === "Confirmado" ? "APROBADO" : "RECHAZADO"),
        CODIGO_AUTORIZACION: authorizationCodeVal,
        ULTIMOS_DIGITOS: posResult?.lastFourDigits ?? (lastFourDigitsVal ? `****${lastFourDigitsVal}` : ""),
        TIPO_TARJETA: posResult?.cardType ?? "",
        MARCA_TARJETA: posResult?.cardBrand ?? "",
        TERMINAL_ID: posResult?.terminalId ?? (posResult?.raw as any)?.N_TERMINAL ?? "",
        authorization_code: authorizationCodeVal,
        nro_operation: nroOperationVal,
        code_klap: codeKlapVal,
        last_four_digits: lastFourDigitsVal,
        medio_pago: medioPagoFormateado,
        DATOS_ADQUIRENCIA_CLIENTE: {},
        DATOS_ADQUIRENCIA_COMERCIO: {},
        DATOS_ADQUIRENCIA_CLIENTE_IMPRIMIR: "",
        DATOS_ADQUIRENCIA_COMERCIO_IMPRIMIR: "",
      };

      const requestBody = {
        payment_id: paymentData?.id ?? paymentData?.payment_id,
        payment_method: "Tarjeta",
        status,
        authorization_code: authorizationCodeVal,
        nro_operation: nroOperationVal,
        code_klap: codeKlapVal,
        last_four_digits: lastFourDigitsVal,
        medio_pago: medioPagoFormateado,
        pay_info: payInfo,
      };

      console.log(`[confirm_payment] (${status}) Payload a enviar:`, JSON.stringify(requestBody, null, 2));

      const response = await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });

      const responseText = await response.text();
      console.log(`[confirm_payment] (${status}) Respuesta recibida:`, responseText);
      try {
        const responseJson = JSON.parse(responseText);
        if (responseJson.success || responseJson.status) {
          const url =
            responseJson.data?.ticket_file ||
            responseJson.data?.ticket_url ||
            responseJson.data?.url ||
            responseJson.data?.pdf_url ||
            responseJson.ticket_file ||
            responseJson.ticket_url ||
            responseJson.url ||
            null;

          const folio = responseJson.data?.folio ? String(responseJson.data.folio) : null;

          return { ticketUrl: url, folio };
        }
      } catch (e) {}
    } catch (err) {
      console.error(`[confirm_payment] Error al registrar pago (${status}):`, err);
      if (status === "Confirmado") {
        toast({
          title: "Aviso",
          description: "No se pudo registrar la confirmación en el servidor.",
          variant: "destructive",
        });
      }
    }
    return null;
  };

  // ── POS aprobado ───────────────────────────────────────────────────────────
  const handlePosSuccess = async (posResult: PosResult) => {
    console.log("[Index] POS Aprobado recibido con éxito. posResult:", posResult);
    const minutos = paymentData?.minutos ?? 0;
    const monto = posResult.amount ?? paymentData?.monto ?? 0;

    // Notificar al backend y obtener los datos de la confirmación
    const confirmResult = await handleConfirmPayment(posResult, "Confirmado");
    const ticketUrl = confirmResult?.ticketUrl ?? null;
    const folio = confirmResult?.folio ?? null;

    // Avanzar a boleta (la pantalla Boleta gestionará la impresión nativa ESC/POS)
    setPago({ minutos, monto, metodo: "Tarjeta", posResult, ticketUrl, folio });
    setStep("boleta");
  };

  // ── POS rechazado / error ──────────────────────────────────────────────────
  const handlePosReject = async (posResult?: PosResult) => {
    console.log("[Index] Notificando pago rechazado al backend...");
    await handleConfirmPayment(posResult, "Rechazado");
  };

  // ── Manejar clic en "Pagar" con verificación previa de GET_HISTORY ─────────
  const handlePay = async ({ minutos, monto }: { minutos: number; monto: number }) => {
    setIsVerifyingHistory(true);
    try {
      const cleanPatent = (vehicle?.patente || patente || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      const previousCode = lastPartnerCodeRef.current;
      console.log(`[Index] Verificando historial POS al presionar Pagar para patente="${cleanPatent}" code="${previousCode}"...`);

      const check = await checkPosHistory(previousCode, cleanPatent);

      if (check.status === "approved" && check.posResult) {
        console.log("[Index] ✅ Pago previo aprobado encontrado en historial al pulsar Pagar. Recuperando resultado...", check.posResult);
        setIsVerifyingHistory(false);
        await handlePosSuccess(check.posResult);
        return;
      }

      if (check.status === "cancelled") {
        console.log("[Index] Transacción previa en historial figura como cancelada. Siguiendo flujo normal de cobro...");
      } else {
        console.log(`[Index] Estado en historial: ${check.status}. Siguiendo flujo normal...`);
      }
    } catch (err) {
      console.warn("[Index] Error al verificar historial en botón Pagar:", err);
    } finally {
      setIsVerifyingHistory(false);
    }

    // Flujo normal: continuar a pantalla de pago
    setPago({ minutos, monto, metodo: "Tarjeta" });
    setStep("pago");
  };

  // ── POS cancelado / volver al paso previo sin re-consultar al backend ──────
  const handlePosCancel = () => {
    console.log("[Index] Volviendo a pantalla de resumen manteniendo datos originales sin re-consultar...");
    setPago(null);
    setStep("resumen");
  };

  // ── Reset global (limpieza total de memoria al volver al inicio) ─────────────
  const reset = () => {
    lastPartnerCodeRef.current = "";
    setStep("home");
    setPatente("");
    setError(null);
    setVehicle(null);
    setPaymentData(null);
    setPago(null);
  };

  const handleSelectFlow = (flow: FlowOption) => {
    setPatente("");
    setError(null);
    setStep(flow);
  };

  const stepIndex = {
    home: 0,
    qr: 0,
    patente: 0,
    voz: 0,
    resumen: 1,
    pago: 1,
    boleta: 2,
  }[step];

  return (
    <TotemShell
      step={stepIndex}
      hideSteps={step === "home"}
      lang={lang}
      onToggleLang={() => setLang((prev) => (prev === "es" ? "en" : "es"))}
    >
      {step === "home" && (
        <HomeScreen
          onSelectFlow={handleSelectFlow}
          lang={lang}
        />
      )}
      {step === "qr" && (
        <QrScanScreen
          onBack={reset}
          onSwitchToKeyboard={() => {
            setError(null);
            setStep("patente");
          }}
          isLoading={isLoading}
          error={error}
          lang={lang}
        />
      )}
      {step === "patente" && (
        <PatenteKeypad
          value={patente}
          onChange={(v) => setPatente(v)}
          onSubmit={() => handleBuscar()}
          onBack={reset}
          error={error}
          isLoading={isLoading}
          lang={lang}
        />
      )}
      {step === "voz" && (
        <VozPatenteScreen
          value={patente}
          onChange={(v) => setPatente(v)}
          onSubmit={() => handleBuscar()}
          onBack={reset}
          onSwitchToKeyboard={() => {
            setError(null);
            setStep("patente");
          }}
          error={error}
          isLoading={isLoading}
          lang={lang}
        />
      )}
      {step === "resumen" && vehicle && (
        <ResumenEstadia
          vehicle={vehicle}
          onBack={reset}
          onPay={handlePay}
          isVerifying={isVerifyingHistory}
          apiMonto={paymentData?.monto}
          apiMinutos={paymentData?.minutos}
          apiObservation={paymentData?.observation}
          vehicleImage={paymentData?.image}
        />
      )}
      {step === "pago" && vehicle && pago && (
        <PagoScreen
          monto={pago.monto}
          paymentId={paymentData?.id ?? paymentData?.payment_id ?? 0}
          patente={vehicle.patente}
          initialPartnerCode={lastPartnerCodeRef.current}
          onPartnerCodeGenerated={(code) => {
            lastPartnerCodeRef.current = code;
          }}
          onSuccess={handlePosSuccess}
          onReject={handlePosReject}
          onCancel={handlePosCancel}
        />
      )}
      {step === "boleta" && vehicle && pago && (
        <Boleta
          vehicle={vehicle}
          minutos={pago.minutos}
          monto={pago.monto}
          metodo={pago.metodo}
          posResult={pago.posResult}
          ticketUrl={pago.ticketUrl}
          folio={pago.folio}
          onReset={reset}
        />
      )}
    </TotemShell>
  );
};

export default Index;

import { useState, useEffect, useRef } from "react";
import { TotemShell } from "@/components/totem/TotemShell";
import { PatenteKeypad } from "@/components/totem/PatenteKeypad";
import { ResumenEstadia } from "@/components/totem/ResumenEstadia";
import { PagoScreen, PosResult } from "@/components/totem/PagoScreen";
import { Boleta } from "@/components/totem/Boleta";
import { findByPatente, Vehicle } from "@/data/vehicles";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/hooks/use-toast";

type Step = "patente" | "resumen" | "pago" | "boleta";

const Index = () => {
  const { apiFetch } = useAuth();
  const [step, setStep] = useState<Step>("patente");
  const [patente, setPatente] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [paymentData, setPaymentData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(false);
  const autoClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pago, setPago] = useState<{
    minutos: number;
    monto: number;
    metodo: string;
    posResult?: PosResult;
    ticketUrl?: string | null;
    folio?: string | null;
  } | null>(null);

  // ── Auto-limpieza 3s tras error de patente no encontrada ────────────────────
  useEffect(() => {
    if (error && step === "patente") {
      if (autoClearRef.current) clearTimeout(autoClearRef.current);
      autoClearRef.current = setTimeout(() => {
        setPatente("");
        setError(null);
      }, 3000);
    }
    return () => {
      if (autoClearRef.current) clearTimeout(autoClearRef.current);
    };
  }, [error, step]);

  // ── Consultar patente ──────────────────────────────────────────────────────
  const handleBuscar = async (patenteOverride?: string) => {
    const targetPatent = (patenteOverride ?? patente).trim();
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
      const baseUrl = import.meta.env.VITE_API_URL || "https://dev.siga-cps.cl";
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
        setStep("patente");
      }
    } catch (err: any) {
      console.error("Error al calcular pago:", err);
      setError("Error de red al consultar la patente. Por favor, reintenta.");
      setStep("patente");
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
      const baseUrl = import.meta.env.VITE_API_URL || "https://dev.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/operation/cpm/totem_especial/confirm_payment`;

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
        CODIGO_AUTORIZACION: posResult?.authorizationCode ?? "",
        ULTIMOS_DIGITOS: posResult?.lastFourDigits ?? "",
        TIPO_TARJETA: posResult?.cardType ?? "",
        MARCA_TARJETA: posResult?.cardBrand ?? "",
        TERMINAL_ID: posResult?.terminalId ?? "",
        DATOS_ADQUIRENCIA_CLIENTE: {},
        DATOS_ADQUIRENCIA_COMERCIO: {},
        DATOS_ADQUIRENCIA_CLIENTE_IMPRIMIR: "",
        DATOS_ADQUIRENCIA_COMERCIO_IMPRIMIR: "",
      };

      const response = await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment_id: paymentData?.id ?? paymentData?.payment_id,
          payment_method: "Tarjeta",
          pay_info: payInfo,
          status,
        }),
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

  // ── POS cancelado / volver al paso previo ──────────────────────────────────
  const handlePosCancel = () => {
    // Limpiar estado del intento anterior
    setPago(null);
    setPaymentData(null);

    // Regenerar nuevo cálculo (y nuevo payment_id pendiente) llamando al endpoint previo
    const p = patente || vehicle?.patente;
    if (p) {
      handleBuscar(p);
    } else {
      reset();
    }
  };

  // ── Reset global (limpieza total de memoria al volver al inicio) ─────────────
  const reset = () => {
    setStep("patente");
    setPatente("");
    setError(null);
    setVehicle(null);
    setPaymentData(null);
    setPago(null);
  };

  const stepIndex = { patente: 0, resumen: 1, pago: 1, boleta: 2 }[step];

  return (
    <TotemShell step={stepIndex}>
      {step === "patente" && (
        <PatenteKeypad
          value={patente}
          onChange={(v) => { setPatente(v); setError(null); }}
          onSubmit={() => handleBuscar()}
          error={error}
          isLoading={isLoading}
        />
      )}
      {step === "resumen" && vehicle && (
        <ResumenEstadia
          vehicle={vehicle}
          onBack={reset}
          onPay={({ minutos, monto }) => {
            setPago({ minutos, monto, metodo: "Tarjeta" });
            setStep("pago");
          }}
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

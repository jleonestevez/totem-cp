import { useState } from "react";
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
  const [pago, setPago] = useState<{ minutos: number; monto: number; metodo: string; posResult?: PosResult } | null>(null);

  // ── Consultar patente ──────────────────────────────────────────────────────
  const handleBuscar = async () => {
    if (!patente) {
      setError("Por favor, ingresa una patente.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const baseUrl = import.meta.env.VITE_API_URL || "https://dev.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/operation/cpm/totem_especial/calculate_payment`;

      const response = await apiFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patent: patente.replace(/[\s-]/g, "").toLowerCase(),
          level: "todos"
        }),
      });

      const data = await response.json();

      if (response.status === 200 && data.success) {
        const vLocal = findByPatente(patente);
        const apiMinutos = data.data?.minutos || 0;
        const ingresoCalculado = new Date(Date.now() - apiMinutos * 60_000);

        const v: Vehicle = vLocal || {
          patente: patente.toUpperCase(),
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
      }
    } catch (err: any) {
      console.error("Error al calcular pago:", err);
      setError("Error de red al consultar la patente. Por favor, reintenta.");
    } finally {
      setIsLoading(false);
    }
  };

  // ── Confirmar pago en el backend ───────────────────────────────────────────
  const handleConfirmPayment = async (
    posResult: PosResult,
    status: "Confirmado" | "Rechazado"
  ): Promise<string | null> => {
    try {
      const baseUrl = import.meta.env.VITE_API_URL || "https://dev.siga-cps.cl";
      const url = `${baseUrl.replace(/\/$/, "")}/api/operation/cpm/totem_especial/confirm_payment`;

      // Construir pay_info a partir del resultado POS
      const payInfo = {
        TOTAL: String(posResult.amount ?? paymentData?.monto ?? 0),
        BOLETA: {
          numero: posResult.ticketNumber ?? "",
          operacion: posResult.operationNumber ?? "",
        },
        ESTADO: status === "Confirmado" ? "APROBADO" : "RECHAZADO",
        PROPINA: "0",
        MEDIO_PAGO: posResult.cardType?.toUpperCase() ?? "TARJETA",
        MENSAJE_VISOR: posResult.message ?? (status === "Confirmado" ? "APROBADO" : "RECHAZADO"),
        CODIGO_AUTORIZACION: posResult.authorizationCode ?? "",
        ULTIMOS_DIGITOS: posResult.lastFourDigits ?? "",
        TIPO_TARJETA: posResult.cardType ?? "",
        MARCA_TARJETA: posResult.cardBrand ?? "",
        TERMINAL_ID: posResult.terminalId ?? "",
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
      console.log("[confirm_payment] Respuesta de confirmación recibida:", responseText);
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

          if (url) {
            console.log("[confirm_payment] URL de ticket obtenida del servidor:", url);
            return url;
          }
        }
      } catch (e) {}
    } catch (err) {
      // No bloquear el flujo si falla la confirmación; solo loguear
      console.error("[confirm_payment] Error al confirmar pago:", err);
      toast({
        title: "Aviso",
        description: "No se pudo registrar la confirmación en el servidor.",
        variant: "destructive",
      });
    }
    return null;
  };

  // ── POS aprobado ───────────────────────────────────────────────────────────
  const handlePosSuccess = async (posResult: PosResult) => {
    const minutos = paymentData?.minutos ?? 0;
    const monto = posResult.amount ?? paymentData?.monto ?? 0;

    // Notificar al backend y obtener la URL del ticket PDF
    const ticketUrl = await handleConfirmPayment(posResult, "Confirmado");

    if (ticketUrl) {
      console.log("[Index] Imprimiendo ticket PDF obtenido:", ticketUrl);
      const api = (window as any).electronAPI?.pos;
      if (api?.printPdf) {
        try {
          await api.printPdf(ticketUrl);
          toast({
            title: "Impresión",
            description: "Enviando ticket de pago a la impresora...",
          });
        } catch (printErr: any) {
          console.error("[Index] Error al imprimir ticket PDF:", printErr);
          toast({
            title: "Error de Impresión",
            description: "No se pudo imprimir la boleta. Reintenta desde la pantalla.",
            variant: "destructive",
          });
        }
      } else {
        console.warn("[Index] API de impresión de PDF no disponible en este entorno.");
      }
    } else {
      console.warn("[Index] No se recibió ticket_file del servidor.");
    }

    // Avanzar a boleta
    setPago({ minutos, monto, metodo: "Tarjeta", posResult, ticketUrl });
    setStep("boleta");
  };

  // ── POS cancelado desde la pantalla de pago ────────────────────────────────
  const handlePosCancel = () => {
    setStep("resumen");
  };

  // ── Reset global ───────────────────────────────────────────────────────────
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
          onSubmit={handleBuscar}
          error={error}
          isLoading={isLoading}
        />
      )}
      {step === "resumen" && vehicle && (
        <ResumenEstadia
          vehicle={vehicle}
          onBack={() => setStep("patente")}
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
          onReset={reset}
        />
      )}
    </TotemShell>
  );
};

export default Index;

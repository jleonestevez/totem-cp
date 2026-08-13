import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Vehicle } from "@/data/vehicles";
import { formatCLP, formatDuracion } from "@/lib/tarifa";
import { Printer, RotateCcw, CheckCircle2, ArrowRight } from "lucide-react";
import logo from "@/assets/central-parking-logo.png";
import { PosResult } from "@/components/totem/PagoScreen";

type Props = {
  vehicle: Vehicle;
  minutos: number;
  monto: number;
  metodo: string;
  posResult?: PosResult;
  ticketUrl?: string | null;
  onReset: () => void;
};

export const Boleta = ({ vehicle, minutos, monto, metodo, posResult, ticketUrl, onReset }: Props) => {
  const folio = "B" + Math.floor(100000 + Math.random() * 900000);
  const ahora = new Date();
  const salidaLimite = new Date(Date.now() + 15 * 60_000);

  const [hasPrinter, setHasPrinter] = useState<boolean | null>(null);
  const [countdown, setCountdown] = useState(8);
  const printedRef = useRef(false);

  // 1. Verificar si hay impresora física disponible
  useEffect(() => {
    const check = async () => {
      const api = (window as any).electronAPI?.pos;
      if (api?.checkPrinter) {
        try {
          const res = await api.checkPrinter();
          setHasPrinter(res.available);
        } catch {
          setHasPrinter(false);
        }
      } else {
        // Entorno web sin Electron -> asume sin impresora para mostrar la boleta digital
        setHasPrinter(false);
      }
    };
    check();
  }, []);

  // 2. Impresión automática si hay impresora detectada
  useEffect(() => {
    if (hasPrinter === true && !printedRef.current) {
      printedRef.current = true;

      const triggerPrint = async () => {
        const api = (window as any).electronAPI?.pos;
        let printed = false;

        if (ticketUrl && api?.printPdf) {
          try {
            await api.printPdf(ticketUrl);
            printed = true;
          } catch (err) {
            console.error("[Boleta] Error en impresión automática PDF, usando fallback ESC/POS:", err);
          }
        }

        if (!printed && api?.printRawTicket) {
          try {
            await api.printRawTicket({
              patente: vehicle.patente,
              monto: monto,
              folio: folio,
              authCode: posResult?.authorizationCode,
              cardBrand: posResult?.cardBrand,
              lastFourDigits: posResult?.lastFourDigits,
            });
          } catch (rawErr) {
            console.error("[Boleta] Error en impresión raw ticket:", rawErr);
          }
        }
      };

      triggerPrint();
    }
  }, [hasPrinter, ticketUrl, vehicle, monto, folio, posResult]);

  // 3. Conteo regresivo para volver al inicio automáticamente cuando hay impresora
  useEffect(() => {
    if (hasPrinter === true) {
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            onReset();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [hasPrinter, onReset]);

  const handleManualPrint = async () => {
    const api = (window as any).electronAPI?.pos;
    if (ticketUrl && api?.printPdf) {
      try {
        await api.printPdf(ticketUrl);
      } catch (err) {
        console.error("[Boleta] Error al imprimir PDF remoto:", err);
        window.print();
      }
    } else {
      window.print();
    }
  };

  // 🖨️ SI LA IMPRESORA ESTÁ DETECTADA: Pantalla limpia de éxito e impresión automática sin boleta en pantalla
  if (hasPrinter === true) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-between py-6 text-center text-white min-h-0">
        <div className="flex-1 flex flex-col items-center justify-center space-y-6 max-w-lg mx-auto">
          {/* Icono animado de éxito */}
          <div className="relative flex items-center justify-center">
            <div className="absolute h-24 w-24 rounded-full bg-primary/20 animate-ping" />
            <div className="h-20 w-20 rounded-full bg-primary/30 border-2 border-primary flex items-center justify-center text-primary shadow-[var(--shadow-yellow)]">
              <CheckCircle2 className="h-12 w-12" />
            </div>
          </div>

          {/* Mensaje Principal */}
          <div className="space-y-2">
            <h2 className="text-3xl font-black tracking-tight bg-gradient-to-b from-white to-zinc-300 bg-clip-text text-transparent">
              ¡Pago Exitoso!
            </h2>
            <p className="text-primary font-bold text-base flex items-center justify-center gap-2">
              <Printer className="h-5 w-5 animate-pulse" />
              Imprimiendo tu comprobante en la bandeja...
            </p>
          </div>

          {/* Información del tiempo límite */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-5 w-full space-y-1">
            <div className="text-white/60 text-xs font-semibold uppercase tracking-wider">
              Tiempo para retirar tu vehículo
            </div>
            <div className="text-primary font-mono text-3xl font-black">
              15 MINUTOS
            </div>
            <div className="text-white/40 text-xs">
              Límite de salida: <span className="text-white font-mono font-bold">{salidaLimite.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</span>
            </div>
          </div>

          {/* Contador de retorno automático */}
          <div className="text-white/40 text-xs flex items-center gap-2 bg-black/40 px-4 py-2 rounded-full border border-white/5">
            <span>Volviendo al inicio en <strong className="text-primary font-mono">{countdown}s</strong></span>
          </div>
        </div>

        {/* Botón para finalizar de inmediato */}
        <div className="w-full max-w-sm pt-2 flex-shrink-0">
          <Button
            size="lg"
            onClick={onReset}
            className="w-full h-13 bg-white text-black hover:bg-white/90 font-black text-sm uppercase tracking-wider rounded-xl shadow-lg"
          >
            Finalizar Ahora
            <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        </div>
      </div>
    );
  }

  // 📄 SI LA IMPRESORA NO ESTÁ DETECTADA: Mostrar la boleta digital completa en pantalla
  return (
    <div className="space-y-4 max-w-md mx-auto">
      <div className="text-center">
        <CheckCircle2 className="h-12 w-12 text-primary mx-auto" />
        <h2 className="text-2xl font-black mt-2">¡Pago exitoso!</h2>
        <p className="text-white/60 text-xs mt-0.5">
          Tienes <span className="text-primary font-semibold">15 minutos</span> para retirar tu vehículo
        </p>
      </div>

      {/* Boleta física simulada en pantalla */}
      <div className="print-area bg-white text-black rounded-2xl p-5 mx-auto w-full font-mono text-xs shadow-[var(--shadow-card)]">
        <div className="text-center border-b border-dashed border-black/30 pb-2">
          <img src={logo} alt="Central Parking" className="h-8 mx-auto mb-1" />
          <div className="text-[10px]">Central Parking Chile S.A.</div>
          <div className="text-[10px]">RUT: 96.000.000-0</div>
        </div>

        <div className="py-2 text-center border-b border-dashed border-black/30">
          <div className="text-[10px] tracking-widest">BOLETA ELECTRÓNICA</div>
          <div className="font-bold text-sm">N° {folio}</div>
          <div className="text-[10px]">{ahora.toLocaleString("es-CL")}</div>
        </div>

        <div className="py-2 space-y-1 border-b border-dashed border-black/30 text-[11px]">
          <Row k="Patente" v={vehicle.patente} />
          <Row k="Ingreso" v={vehicle.ingreso.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })} />
          <Row k="Salida" v={ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })} />
          <Row k="Estadía" v={formatDuracion(minutos)} />
        </div>

        <div className="py-2 space-y-1 border-b border-dashed border-black/30 text-[11px]">
          <Row k="Subtotal" v={formatCLP(Math.round(monto / 1.19))} />
          <Row k="IVA 19%" v={formatCLP(monto - Math.round(monto / 1.19))} />
          <div className="flex justify-between font-black text-sm pt-1">
            <span>TOTAL</span>
            <span>{formatCLP(monto)}</span>
          </div>
        </div>

        <div className="py-2 text-[10px] space-y-1 border-b border-dashed border-black/30">
          <Row k="Forma pago" v={metodo.toUpperCase()} />
          {posResult?.cardBrand && (
            <Row k="Tarjeta" v={`${posResult.cardBrand} ${posResult.cardType ?? ""}`.trim()} />
          )}
          {posResult?.lastFourDigits && (
            <Row k="Número" v={posResult.lastFourDigits} />
          )}
          {posResult?.authorizationCode && (
            <Row k="Cód. Auth." v={posResult.authorizationCode} />
          )}
          {posResult?.ticketNumber && (
            <Row k="Boleta" v={posResult.ticketNumber} />
          )}
          <Row k="Estado" v="APROBADO" />
        </div>

        <div className="pt-2 text-center text-[10px]">
          <div>Salida antes de:</div>
          <div className="font-bold text-sm">
            {salidaLimite.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="mt-1 font-semibold">¡Gracias por preferirnos!</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 pt-1">
        <Button
          size="lg"
          onClick={handleManualPrint}
          className="h-12 bg-primary text-primary-foreground hover:bg-primary/90 font-bold text-xs shadow-[var(--shadow-yellow)]"
        >
          <Printer className="h-4 w-4 mr-1.5" />
          Imprimir boleta
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={onReset}
          className="h-12 bg-transparent border-white/20 text-white hover:bg-white/10 hover:text-white font-bold text-xs"
        >
          <RotateCcw className="h-4 w-4 mr-1.5" />
          Finalizar
        </Button>
      </div>
    </div>
  );
};

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3">
    <span className="text-black/60">{k}</span>
    <span className="font-semibold text-right">{v}</span>
  </div>
);

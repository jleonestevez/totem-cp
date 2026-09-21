import { Vehicle } from "@/data/vehicles";
import { Button } from "@/components/ui/button";
import { Car, Clock, MapPin, ArrowLeft, CreditCard, Camera, Loader2 } from "lucide-react";
import { calcularMinutos, calcularMonto, formatCLP, formatDuracion, TARIFA } from "@/lib/tarifa";
import capturaIngreso from "@/assets/captura-ingreso.jpg";

type Props = {
  vehicle: Vehicle;
  onBack: () => void;
  onPay: (info: { minutos: number; monto: number }) => void;
  apiMonto?: number;
  apiMinutos?: number;
  apiObservation?: string;
  vehicleImage?: string;
  isVerifying?: boolean;
};

export const ResumenEstadia = ({ vehicle, onBack, onPay, apiMonto, apiMinutos, apiObservation, vehicleImage, isVerifying }: Props) => {
  const minutos = apiMinutos !== undefined ? apiMinutos : calcularMinutos(vehicle.ingreso);
  const monto = apiMonto !== undefined ? apiMonto : calcularMonto(minutos);

  return (
    <div className="h-full w-full flex flex-col justify-between min-h-0 gap-2 max-w-4xl mx-auto">
      {/* 1. Header compacto */}
      <div className="text-center flex-shrink-0">
        <h2 className="text-lg md:text-xl font-black tracking-tight">Vehículo encontrado</h2>
        <p className="text-white/60 text-xs mt-0.5">Revisa el detalle antes de pagar</p>
      </div>

      {/* Contenido principal con la diagramación original vertical compactada */}
      <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
        {/* 2. Vehicle Card */}
        <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 md:p-3 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 md:h-11 md:w-11 rounded-lg bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0">
              <Car className="h-5 w-5 md:h-6 md:w-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-mono text-xl md:text-2xl font-black text-primary tracking-widest leading-none">
                {vehicle.patente}
              </div>
              <div className="flex items-center gap-1 text-white/50 text-[11px] mt-1">
                <MapPin className="h-3 w-3" />
                {vehicle.ubicacion}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Captura LPR */}
        <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black/40 flex-1 min-h-[110px] max-h-[180px]">
          <img
            src={vehicleImage || capturaIngreso}
            alt={`Captura de ingreso del vehículo ${vehicle.patente}`}
            className="w-full h-full object-cover"
            onError={(e) => { (e.currentTarget as HTMLImageElement).src = capturaIngreso; }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/40 pointer-events-none" />
          <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-black/60 backdrop-blur px-2 py-0.5 rounded-md">
            <div className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-[9px] uppercase tracking-widest text-white/90 font-semibold">LPR · Entrada</span>
          </div>
          <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-black/60 backdrop-blur px-2 py-0.5 rounded-md">
            <Camera className="h-3 w-3 text-primary" />
            <span className="text-[9px] font-mono text-white/90">
              {vehicle.ingreso.toLocaleString("es-CL", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}
            </span>
          </div>
          <div className="absolute bottom-2 left-2 right-2 flex items-end justify-between">
            <span className="text-[9px] text-white/70 font-mono">Cámara entrada · Validez 97%</span>
            <span className="font-mono text-xs md:text-sm font-black text-primary bg-black/70 px-2 py-0.5 rounded tracking-widest">
              {vehicle.patente}
            </span>
          </div>
        </div>

        {/* 4. Stay Info Grid */}
        <div className="grid grid-cols-2 gap-2 flex-shrink-0">
          <div className="bg-white/5 border border-white/10 rounded-xl p-2.5">
            <div className="text-[9px] uppercase tracking-widest text-white/50 font-bold">Ingreso</div>
            <div className="text-white font-semibold text-xs mt-0.5">
              {vehicle.ingreso.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-xl p-2.5">
            <div className="text-[9px] uppercase tracking-widest text-white/50 font-bold">Estadía</div>
            <div className="text-white font-semibold text-xs flex items-center gap-1.5 mt-0.5">
              <Clock className="h-3.5 w-3.5 text-primary" />
              {formatDuracion(minutos)}
            </div>
          </div>
        </div>

        {/* 5. Tarifa Breakdown */}
        <div className="bg-black/30 border border-white/5 rounded-xl p-3 space-y-1 text-xs flex-shrink-0">
          {apiObservation ? (
            <div className="text-white/60 text-[11px] italic leading-snug">
              Detalle de cobro: {apiObservation}
            </div>
          ) : (
            <>
              <div className="flex justify-between text-white/70">
                <span>Cortesía ({TARIFA.cortesiaMin} min)</span>
                <span>{formatCLP(0)}</span>
              </div>
              <div className="flex justify-between text-white/70">
                <span>Tarifa minuto (16-60)</span>
                <span>{formatCLP(TARIFA.precioTramo1)} / min</span>
              </div>
              <div className="flex justify-between text-white/70">
                <span>Tarifa minuto (60+)</span>
                <span>{formatCLP(TARIFA.precioTramo2)} / min</span>
              </div>
            </>
          )}
          <div className="h-px bg-white/10 my-1" />
          <div className="flex justify-between items-center pt-0.5">
            <span className="text-white/80 font-bold text-xs uppercase tracking-wider">Total a pagar</span>
            <span className="font-black text-primary text-2xl md:text-3xl">
              {formatCLP(monto)}
            </span>
          </div>
        </div>
      </div>

      {/* 6. Botones de Acción (Fijos en el pie) */}
      <div className="pt-1 flex-shrink-0 grid grid-cols-3 gap-3 border-t border-white/5">
        <Button
          variant="outline"
          size="lg"
          onClick={onBack}
          className="h-11 md:h-13 bg-transparent border-white/20 text-white hover:bg-white/10 hover:text-white font-bold"
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Atrás
        </Button>
        <Button
          size="lg"
          disabled={isVerifying}
          onClick={() => onPay({ minutos, monto })}
          className="col-span-2 h-11 md:h-13 bg-primary text-primary-foreground hover:bg-primary/90 font-black text-base shadow-[var(--shadow-yellow)] disabled:opacity-60"
        >
          {isVerifying ? (
            <>
              <Loader2 className="h-5 w-5 mr-2 animate-spin" />
              Verificando pago...
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5 mr-2" />
              Pagar {formatCLP(monto)}
            </>
          )}
        </Button>
      </div>
    </div>
  );
};

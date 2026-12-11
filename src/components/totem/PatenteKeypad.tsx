import { Delete, Search, AlertCircle, ArrowLeft } from "lucide-react";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack?: () => void;
  error?: string | null;
  isLoading?: boolean;
  lang?: "es" | "en";
};

// Teclado horizontal pensado para adultos mayores: teclas grandes,
// alto contraste, letras y números separados para evitar confusiones.
const ROW_LETTERS = [
  ["A","B","C","D","E","F","G","H","I","J"],
  ["K","L","M","N","O","P","Q","R","S","T"],
  ["U","V","W","X","Y","Z"],
];
const ROW_NUMBERS = ["1","2","3","4","5","6","7","8","9","0"];

export const PatenteKeypad = ({
  value,
  onChange,
  onSubmit,
  onBack,
  error,
  isLoading = false,
  lang = "es",
}: Props) => {
  const press = (k: string) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (value.replace(/[\s-]/g, "").length >= 6) return;
    onChange((value + k).toUpperCase());
  };

  return (
    <div className="h-full flex flex-col justify-between gap-3 min-h-0">
      {/* ARRIBA: botón volver + título */}
      <div className="flex items-center justify-between">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 hover:text-white font-bold text-sm transition active:scale-95 select-none"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{lang === "en" ? "Back" : "Volver"}</span>
          </button>
        ) : (
          <div className="w-[92px]" />
        )}

        <h1 className="text-2xl md:text-3xl font-black tracking-tight leading-tight text-white select-none text-center">
          {lang === "en" ? (
            <>
              Type your <span className="text-primary">plate</span>
            </>
          ) : (
            <>
              Digita tu <span className="text-primary">patente</span>
            </>
          )}
        </h1>

        <div className="w-[92px]" />
      </div>

      {/* DISPLAY DE PATENTE CENTRADO */}
      <div className="w-full flex flex-col gap-3">
        <div className="w-full max-w-2xl mx-auto bg-primary rounded-2xl p-2.5 md:p-3 flex items-center justify-between gap-2.5 border border-primary/20 shadow-lg">
          {Array.from({ length: 6 }).map((_, idx) => {
            const char = value[idx] || "";
            return (
              <div
                key={idx}
                className="flex-1 h-14 md:h-16 rounded-xl border-2 border-black/80 flex items-center justify-center bg-[#fadb42] shadow-inner"
              >
                <span className="text-black font-sans font-black text-3xl md:text-4xl select-none">
                  {char}
                </span>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="relative bg-white border-2 border-red-600 rounded-2xl px-5 py-3.5 shadow-2xl flex flex-col items-center justify-center gap-2 animate-in fade-in zoom-in-95 duration-200 overflow-hidden">
            <div className="flex items-center justify-center gap-3">
              <AlertCircle className="h-6 w-6 text-red-600 shrink-0" />
              <span className="text-red-700 font-black text-base md:text-lg text-center leading-snug select-none">
                {error}
              </span>
            </div>
            <div className="w-full h-1.5 bg-red-100 rounded-full overflow-hidden">
              <div 
                className="h-full bg-red-600 rounded-full"
                style={{
                  width: '100%',
                  animation: 'shrinkWidth 10s linear forwards'
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* ABAJO: teclado grande sin divisores (+20% adicional) */}
      <div className="flex flex-col gap-2.5 md:gap-3">
        {/* ROW LETRAS */}
        {ROW_LETTERS.map((row, i) => (
          <div key={i} className="grid grid-cols-10 gap-2 md:gap-2.5">
            {row.map((k) => (
              <button
                key={k}
                onClick={() => press(k)}
                className="h-[64px] md:h-[74px] rounded-2xl bg-[#2a2a2a] hover:bg-zinc-700 active:bg-primary active:text-black border border-zinc-800 text-white font-black text-2xl md:text-3xl transition active:scale-95 flex items-center justify-center select-none shadow-md"
              >
                {k}
              </button>
            ))}
            {row.length < 10 && Array.from({ length: 10 - row.length }).map((_, idx) => (
              <div key={`spacer-${idx}`} className="h-[64px] md:h-[74px] rounded-2xl" />
            ))}
          </div>
        ))}

        {/* ROW NÚMEROS Y ACCIONES */}
        <div className="grid grid-cols-12 gap-2 md:gap-2.5">
          {ROW_NUMBERS.map((k) => (
            <button
              key={k}
              onClick={() => press(k)}
              className="h-[64px] md:h-[74px] rounded-2xl bg-[#2a2a2a] hover:bg-zinc-700 active:bg-primary active:text-black border border-zinc-800 text-white font-black text-2xl md:text-3xl transition active:scale-95 flex items-center justify-center select-none shadow-md"
            >
              {k}
            </button>
          ))}
          <button
            onClick={() => onChange("")}
            className="h-[64px] md:h-[74px] rounded-2xl bg-[#2a2a2a] hover:bg-zinc-700 active:bg-primary active:text-black border border-zinc-800 text-white font-black text-sm md:text-lg transition flex items-center justify-center select-none shadow-md px-1"
          >
            {lang === "en" ? "Clear" : "Limpiar"}
          </button>
          <button
            onClick={() => press("⌫")}
            className="h-[64px] md:h-[74px] rounded-2xl bg-[#2a2a2a] hover:bg-zinc-700 active:bg-primary active:text-black border border-zinc-800 text-white font-black transition flex items-center justify-center gap-1 text-sm md:text-lg select-none shadow-md"
            aria-label="Borrar"
          >
            <Delete className="h-7 w-7" />
          </button>
        </div>
      </div>

      {/* BOTÓN BUSCAR MI VEHÍCULO */}
      <button
        onClick={onSubmit}
        disabled={isLoading || value.replace(/[\s-]/g, "").length < 4}
        className={[
          "w-full py-4 md:py-5 rounded-2xl text-xl md:text-2xl font-black flex items-center justify-center gap-3 transition-all duration-200 select-none shadow-lg",
          (isLoading || value.replace(/[\s-]/g, "").length < 4)
            ? "bg-[#6c5816] text-black/40 cursor-not-allowed border border-[#6c5816]/20"
            : "bg-primary text-black hover:bg-primary/90 active:scale-[0.99] shadow-[var(--shadow-yellow)] border border-primary/20",
        ].join(" ")}
      >
        {isLoading ? (
          <>
            <span className="animate-spin inline-block h-6 w-6 border-2 border-black border-t-transparent rounded-full mr-2" />
            {lang === "en" ? "Checking plate..." : "Consultando patente..."}
          </>
        ) : (
          <>
            <Search className="h-7 w-7" />
            {lang === "en" ? "Find my vehicle" : "Buscar mi vehículo"}
          </>
        )}
      </button>
    </div>
  );
};


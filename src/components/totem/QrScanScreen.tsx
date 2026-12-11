import { AlertCircle, ArrowLeft, Keyboard, Loader2, QrCode } from "lucide-react";

type Props = {
  onBack: () => void;
  onSwitchToKeyboard: () => void;
  isLoading?: boolean;
  error?: string | null;
  lang?: "es" | "en";
};

const COPY = {
  es: {
    back: "Volver",
    titlePrefix: "Escanea tu",
    titleHighlight: "ticket QR",
    instruction: "Acerca el código QR de tu ticket al lector de abajo ↙",
    loading: "Consultando ticket...",
    ready: "Lector activo · Esperando código QR",
    fallback: "¿Problemas con el QR? Digitar patente",
  },
  en: {
    back: "Back",
    titlePrefix: "Scan your",
    titleHighlight: "QR ticket",
    instruction: "Hold your ticket's QR code near the reader below ↙",
    loading: "Checking ticket...",
    ready: "Scanner active · Waiting for QR code",
    fallback: "Issues with QR? Type your plate",
  },
} as const;

export const QrScanScreen = ({
  onBack,
  onSwitchToKeyboard,
  isLoading = false,
  error,
  lang = "es",
}: Props) => {
  const t = COPY[lang];

  return (
    <div className="h-full w-full flex flex-col justify-between min-h-0 max-w-4xl mx-auto select-none">
      {/* Top Row */}
      <div className="flex items-center justify-between flex-shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 hover:text-white font-bold text-sm transition active:scale-95"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.back}</span>
        </button>

        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
          {t.titlePrefix} <span className="text-primary">{t.titleHighlight}</span>
        </h1>

        <div className="w-[92px]" />
      </div>

      {/* Centered Focal Card */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-5 my-4">
        <div className="relative bg-[#1b2129] border-2 border-primary/60 rounded-3xl p-8 md:p-10 flex flex-col items-center justify-center gap-5 shadow-[0_0_50px_rgba(255,204,0,0.12)] max-w-lg w-full text-center">
          <div className="relative h-32 w-32 md:h-36 md:w-36 rounded-2xl border-2 border-primary bg-primary/10 flex items-center justify-center">
            {isLoading ? (
              <Loader2 className="h-16 w-16 text-primary animate-spin" />
            ) : (
              <QrCode className="h-20 w-20 text-primary animate-pulse" />
            )}
            <span className="absolute -top-1.5 -left-1.5 h-5 w-5 border-t-4 border-l-4 border-primary rounded-tl-lg" />
            <span className="absolute -top-1.5 -right-1.5 h-5 w-5 border-t-4 border-r-4 border-primary rounded-tr-lg" />
            <span className="absolute -bottom-1.5 -left-1.5 h-5 w-5 border-b-4 border-l-4 border-primary rounded-bl-lg" />
            <span className="absolute -bottom-1.5 -right-1.5 h-5 w-5 border-b-4 border-r-4 border-primary rounded-br-lg" />
          </div>

          <div className="space-y-1.5">
            <p className="text-lg md:text-xl font-black text-white leading-snug">
              {isLoading ? t.loading : t.instruction}
            </p>
            {!isLoading && (
              <p className="text-xs md:text-sm text-primary/80 font-semibold uppercase tracking-widest">
                {t.ready}
              </p>
            )}
          </div>
        </div>

        {error && (
          <div className="relative bg-white border-2 border-red-600 rounded-2xl px-5 py-3.5 shadow-2xl flex flex-col items-center justify-center gap-2 animate-in fade-in zoom-in-95 duration-200 overflow-hidden max-w-lg w-full">
            <div className="flex items-center justify-center gap-3">
              <AlertCircle className="h-6 w-6 text-red-600 shrink-0" />
              <span className="text-red-700 font-black text-base md:text-lg text-center leading-snug">
                {error}
              </span>
            </div>
            <div className="w-full h-1.5 bg-red-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-red-600 rounded-full"
                style={{
                  width: "100%",
                  animation: "shrinkWidth 10s linear forwards",
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Secondary Fallback Action */}
      <div className="flex justify-center flex-shrink-0 pb-1">
        <button
          type="button"
          onClick={onSwitchToKeyboard}
          className="flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-[#2b333e] hover:bg-[#343e4c] border border-white/10 text-white font-bold text-sm md:text-base transition active:scale-95"
        >
          <Keyboard className="h-5 w-5 text-primary" />
          <span>{t.fallback}</span>
        </button>
      </div>
    </div>
  );
};

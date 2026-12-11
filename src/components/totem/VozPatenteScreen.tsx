import { useEffect, useRef } from "react";
import { AlertCircle, ArrowLeft, Keyboard, Mic, MicOff, Search } from "lucide-react";
import { useVoicePatente } from "@/hooks/useVoicePatente";
import { playSectionAudio, stopSectionAudio } from "@/lib/sectionAudio";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  onSwitchToKeyboard: () => void;
  error?: string | null;
  isLoading?: boolean;
  lang?: "es" | "en";
};

const COPY = {
  es: {
    back: "Volver",
    titlePrefix: "Dicta tu",
    titleHighlight: "patente",
    listening: "Escuchando... Di las letras y números, ej: H P K R 4 8",
    idle: "Toca el micrófono para volver a dictar",
    processing: "Procesando audio...",
    unsupported: "Dictado por voz no disponible",
    editKeyboard: "Editar con teclado",
    search: "Buscar mi vehículo",
    searching: "Consultando patente...",
  },
  en: {
    back: "Back",
    titlePrefix: "Speak your",
    titleHighlight: "plate",
    listening: "Listening... Say the letters and numbers, e.g. H P K R 4 8",
    idle: "Tap the microphone to speak again",
    processing: "Processing audio...",
    unsupported: "Voice dictation unavailable",
    editKeyboard: "Edit with keyboard",
    search: "Find my vehicle",
    searching: "Checking plate...",
  },
} as const;

export const VozPatenteScreen = ({
  value,
  onChange,
  onSubmit,
  onBack,
  onSwitchToKeyboard,
  error,
  isLoading = false,
  lang = "es",
}: Props) => {
  const t = COPY[lang];
  const autoStartedRef = useRef(false);

  const { listening, processing, supported, startListening, stopListening, toggleVoice } =
    useVoicePatente({
      onRecognized: onChange,
      lang,
    });

  // Reproducir bienvenida antes de abrir el micrófono (protegido contra doble ejecución en StrictMode)
  useEffect(() => {
    let mounted = true;
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      playSectionAudio("voz", {
        onEnded: () => {
          if (mounted) {
            void startListening();
          }
        },
      });
    }

    return () => {
      mounted = false;
      stopSectionAudio();
      void stopListening();
    };
  }, [startListening, stopListening]);

  const canSubmit = !isLoading && value.replace(/[\s-]/g, "").length >= 4;

  return (
    <div className="h-full w-full flex flex-col justify-between min-h-0 max-w-4xl mx-auto select-none gap-3">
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

      {/* Center Microphone & Helper Text */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4">
        {supported ? (
          <button
            type="button"
            onClick={() => {
              stopSectionAudio();
              void toggleVoice();
            }}
            disabled={processing}
            className={[
              "h-32 w-32 md:h-36 md:w-36 rounded-full flex items-center justify-center transition-all duration-200 border-4 active:scale-95",
              listening
                ? "bg-primary border-primary/40 text-black shadow-[0_0_50px_rgba(255,204,0,0.45)] animate-pulse"
                : "bg-[#2b333e] hover:bg-[#343e4c] border-white/15 text-primary shadow-xl",
            ].join(" ")}
            aria-label={t.titleHighlight}
          >
            <Mic className="h-14 w-14 md:h-16 md:w-16 stroke-[2.2]" />
          </button>
        ) : (
          <div className="h-32 w-32 rounded-full bg-zinc-900 border-2 border-zinc-800 flex items-center justify-center text-white/30">
            <MicOff className="h-12 w-12" />
          </div>
        )}

        <p className="text-sm md:text-base font-semibold text-white/75 text-center max-w-md">
          {!supported
            ? t.unsupported
            : processing
            ? t.processing
            : listening
            ? t.listening
            : t.idle}
        </p>

        {/* 6-box Yellow Plate Display */}
        <div className="w-full max-w-xl bg-primary rounded-2xl p-2.5 md:p-3 flex items-center justify-between gap-2 border border-primary/20 shadow-lg">
          {Array.from({ length: 6 }).map((_, idx) => {
            const char = value[idx] || "";
            return (
              <div
                key={idx}
                className="flex-1 h-14 md:h-16 rounded-xl border-2 border-black/80 flex items-center justify-center bg-[#fadb42] shadow-inner"
              >
                <span className="text-black font-sans font-black text-2xl md:text-3xl">
                  {char}
                </span>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="relative bg-white border-2 border-red-600 rounded-2xl px-5 py-3 shadow-2xl flex flex-col items-center justify-center gap-2 animate-in fade-in zoom-in-95 duration-200 overflow-hidden w-full max-w-xl">
            <div className="flex items-center justify-center gap-3">
              <AlertCircle className="h-6 w-6 text-red-600 shrink-0" />
              <span className="text-red-700 font-black text-sm md:text-base text-center leading-snug">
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

      {/* Bottom Action Row */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.6fr] gap-3 flex-shrink-0">
        <button
          type="button"
          onClick={onSwitchToKeyboard}
          className="py-4 md:py-5 rounded-2xl bg-[#2b333e] hover:bg-[#343e4c] border border-white/10 text-white font-bold text-base md:text-lg flex items-center justify-center gap-2.5 transition active:scale-[0.99]"
        >
          <Keyboard className="h-5 w-5 text-primary" />
          <span>{t.editKeyboard}</span>
        </button>

        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className={[
            "py-4 md:py-5 rounded-2xl text-xl md:text-2xl font-black flex items-center justify-center gap-3 transition-all duration-200 shadow-lg",
            !canSubmit
              ? "bg-[#6c5816] text-black/40 cursor-not-allowed border border-[#6c5816]/20"
              : "bg-primary text-black hover:bg-primary/90 active:scale-[0.99] shadow-[var(--shadow-yellow)] border border-primary/20",
          ].join(" ")}
        >
          {isLoading ? (
            <>
              <span className="animate-spin inline-block h-6 w-6 border-2 border-black border-t-transparent rounded-full mr-2" />
              {t.searching}
            </>
          ) : (
            <>
              <Search className="h-7 w-7" />
              {t.search}
            </>
          )}
        </button>
      </div>
    </div>
  );
};

import { CreditCard, Headphones, Keyboard, Mic, QrCode } from "lucide-react";

export type FlowOption = "qr" | "patente" | "voz";

type Props = {
  onSelectFlow: (flow: FlowOption) => void;
  lang: "es" | "en";
};

const COPY = {
  es: {
    title: "Hola, ¿cómo buscamos tu estadía?",
    subtitle: "Elige una opción para pagar tu estacionamiento",
    qrTitle: "Escanea tu ticket",
    qrSubtitle: "Acerca el QR al lector de abajo ↙",
    patenteTitle: "Digita tu patente",
    patenteSubtitle: "Con el teclado en pantalla",
    vozTitle: "Dicta tu patente",
    vozSubtitle: "Di las letras y números en voz alta",
    footerCards: "Solo tarjetas de crédito y débito",
    footerHelp: "¿Necesitas ayuda? Presiona el citófono ↓",
  },
  en: {
    title: "Hi, how should we find your stay?",
    subtitle: "Choose an option to pay for your parking",
    qrTitle: "Scan your ticket",
    qrSubtitle: "Hold the QR near the reader below ↙",
    patenteTitle: "Type your plate",
    patenteSubtitle: "Using the on-screen keyboard",
    vozTitle: "Speak your plate",
    vozSubtitle: "Say the letters and numbers aloud",
    footerCards: "Credit & debit cards only",
    footerHelp: "Need help? Press the intercom ↓",
  },
} as const;

export const HomeScreen = ({ onSelectFlow, lang }: Props) => {
  const t = COPY[lang];

  return (
    <div className="h-full w-full flex flex-col justify-between min-h-0 select-none">
      {/* Heading */}
      <div className="mt-1 mb-5 flex-shrink-0">
        <h1 className="text-3xl md:text-4xl font-black tracking-tight text-white leading-tight">
          {t.title}
        </h1>
        <p className="text-sm md:text-base text-white/55 mt-1">{t.subtitle}</p>
      </div>

      {/* 3-column card grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 flex-1 min-h-0">
        {/* 1. QR Card */}
        <button
          type="button"
          onClick={() => onSelectFlow("qr")}
          className="bg-primary hover:bg-primary/95 text-black rounded-2xl p-6 md:p-7 flex flex-col justify-between text-left transition active:scale-[0.98] shadow-[var(--shadow-yellow)] min-h-0"
        >
          <div className="flex items-start justify-between">
            <QrCode className="h-11 w-11 md:h-12 md:w-12 text-black stroke-[2.2]" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-black tracking-tight leading-tight text-black">
              {t.qrTitle}
            </h2>
            <p className="text-xs md:text-sm font-semibold text-black/75 mt-1.5">
              {t.qrSubtitle}
            </p>
          </div>
        </button>

        {/* 2. Manual Keyboard Card */}
        <button
          type="button"
          onClick={() => onSelectFlow("patente")}
          className="bg-[#2b333e] hover:bg-[#343e4c] border border-white/10 text-white rounded-2xl p-6 md:p-7 flex flex-col justify-between text-left transition active:scale-[0.98] min-h-0"
        >
          <div className="flex items-start justify-between">
            <Keyboard className="h-11 w-11 md:h-12 md:w-12 text-primary stroke-[2]" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-black tracking-tight leading-tight text-white">
              {t.patenteTitle}
            </h2>
            <p className="text-xs md:text-sm text-white/60 mt-1.5">
              {t.patenteSubtitle}
            </p>
          </div>
        </button>

        {/* 3. Voice Dictation Card */}
        <button
          type="button"
          onClick={() => onSelectFlow("voz")}
          className="bg-[#2b333e] hover:bg-[#343e4c] border border-white/10 text-white rounded-2xl p-6 md:p-7 flex flex-col justify-between text-left transition active:scale-[0.98] min-h-0"
        >
          <div className="flex items-start justify-between">
            <Mic className="h-11 w-11 md:h-12 md:w-12 text-primary stroke-[2]" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-black tracking-tight leading-tight text-white">
              {t.vozTitle}
            </h2>
            <p className="text-xs md:text-sm text-white/60 mt-1.5">
              {t.vozSubtitle}
            </p>
          </div>
        </button>
      </div>

      {/* Bottom footer bar */}
      <div className="flex items-center justify-between pt-5 text-xs md:text-sm text-white/50 flex-shrink-0">
        <div className="flex items-center gap-2">
          <CreditCard className="text-primary/80 h-4 w-4 shrink-0" />
          <span>{t.footerCards}</span>
        </div>
        <div className="flex items-center gap-2">
          <Headphones className="text-white/50 h-4 w-4 shrink-0" />
          <span>{t.footerHelp}</span>
        </div>
      </div>
    </div>
  );
};

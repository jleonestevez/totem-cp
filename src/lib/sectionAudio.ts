import homeAudio from "@/assets/audio/home.mp3";
import qrAudio from "@/assets/audio/qr.mp3";
import patenteAudio from "@/assets/audio/patente.mp3";
import vozAudio from "@/assets/audio/voz.mp3";
import resumenAudio from "@/assets/audio/resumen.mp3";
import pagoAudio from "@/assets/audio/pago.mp3";
import boletaAudio from "@/assets/audio/boleta.mp3";

export type AudioSection =
  | "home"
  | "qr"
  | "patente"
  | "voz"
  | "resumen"
  | "pago"
  | "boleta";

const AUDIO_MAP: Record<AudioSection, string> = {
  home: homeAudio,
  qr: qrAudio,
  patente: patenteAudio,
  voz: vozAudio,
  resumen: resumenAudio,
  pago: pagoAudio,
  boleta: boletaAudio,
};

let currentAudio: HTMLAudioElement | null = null;

export function stopSectionAudio(): void {
  if (!currentAudio) return;
  try {
    currentAudio.onended = null;
    currentAudio.onerror = null;
    currentAudio.pause();
    currentAudio.currentTime = 0;
  } catch {}
  currentAudio = null;
}

export function playSectionAudio(
  section: AudioSection,
  options?: { onEnded?: () => void }
): void {
  stopSectionAudio();

  const src = AUDIO_MAP[section];
  if (!src) {
    options?.onEnded?.();
    return;
  }

  let settled = false;
  const finish = () => {
    if (settled) return;
    settled = true;
    options?.onEnded?.();
  };

  try {
    const audio = new Audio(src);
    currentAudio = audio;
    audio.onended = finish;
    audio.onerror = finish;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        console.warn(`[Audio] No se pudo reproducir "${section}":`, err);
        finish();
      });
    }
  } catch (err) {
    console.warn(`[Audio] Error inicializando "${section}":`, err);
    finish();
  }
}

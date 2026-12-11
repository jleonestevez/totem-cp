import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/hooks/use-toast";
import { parsePatente, transcriptToPatente } from "@/lib/patente";

type UseVoicePatenteOptions = {
  onRecognized: (patente: string) => void;
  lang?: "es" | "en";
};

export function useVoicePatente({ onRecognized, lang = "es" }: UseVoicePatenteOptions) {
  const [listening, setListening] = useState(false);
  const [processing] = useState(false);
  const [supported] = useState(true);

  const onRecognizedRef = useRef(onRecognized);
  onRecognizedRef.current = onRecognized;

  const recognitionRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<any>(null);
  const unsubscribeResultRef = useRef<(() => void) | null>(null);
  const unsubscribeErrorRef = useRef<(() => void) | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listeningRef = useRef(false);

  useEffect(() => {
    listeningRef.current = listening;
  }, [listening]);

  // Configuración del Fallback: Reconocimiento de voz local del navegador
  useEffect(() => {
    const SR: any =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      return;
    }
    const rec = new SR();
    rec.lang = lang === "en" ? "en-US" : "es-CL";
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onresult = (event: any) => {
      const alts = event.results[0];
      let best = "";
      let bestScore = -1;
      for (let i = 0; i < alts.length; i++) {
        const parsed = parsePatente(alts[i].transcript);
        if (
          parsed.score > bestScore ||
          (parsed.score === bestScore && parsed.patente.length > best.length)
        ) {
          bestScore = parsed.score;
          best = parsed.patente;
        }
      }
      if (best) {
        onRecognizedRef.current(best);
        toast({ title: "Patente reconocida (Local)", description: best });
      } else {
        toast({
          title: "No te entendí",
          description: "Intenta deletreando, ej: H P K R 4 8",
          variant: "destructive",
        });
      }
    };
    rec.onerror = () => {
      setListening(false);
      toast({
        title: "Error de micrófono",
        description: "Revisa los permisos del navegador.",
        variant: "destructive",
      });
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    return () => {
      try {
        rec.abort();
      } catch {}
    };
  }, [lang]);

  const stopListening = useCallback(async () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (unsubscribeResultRef.current) {
      unsubscribeResultRef.current();
      unsubscribeResultRef.current = null;
    }

    if (unsubscribeErrorRef.current) {
      unsubscribeErrorRef.current();
      unsubscribeErrorRef.current = null;
    }

    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.onaudioprocess = null;
      try {
        scriptProcessorRef.current.disconnect();
      } catch {}
      scriptProcessorRef.current = null;
    }

    if (audioContextRef.current) {
      try {
        await audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setListening(false);

    const isElectron =
      typeof (window as any).electronAPI !== "undefined" &&
      typeof (window as any).electronAPI.voice !== "undefined";

    if (isElectron) {
      try {
        await (window as any).electronAPI.voice.stop();
      } catch (err) {
        console.error("Error al detener transcripción:", err);
      }
    } else {
      try {
        recognitionRef.current?.stop();
      } catch {}
    }
  }, []);

  // Limpieza al desmontar el componente
  useEffect(() => {
    return () => {
      void stopListening();
    };
  }, [stopListening]);

  const startBrowserSpeechRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) {
      toast({
        title: "No soportado",
        description: "Tu navegador o sistema no soporta dictado por voz local ni AWS.",
        variant: "destructive",
      });
      return;
    }
    onRecognizedRef.current("");
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, []);

  const startListening = useCallback(async () => {
    if (processing || listeningRef.current) return;

    const isElectron =
      typeof (window as any).electronAPI !== "undefined" &&
      typeof (window as any).electronAPI.voice !== "undefined";

    onRecognizedRef.current("");

    if (!isElectron) {
      startBrowserSpeechRecognition();
      return;
    }

    try {
      const response = await (window as any).electronAPI.voice.start();

      if (!response.success) {
        toast({
          title: "Error en AWS Transcribe",
          description: response.message || "No se pudo conectar a AWS.",
          variant: "destructive",
        });
        setListening(false);
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
        sampleRate: 16000,
      });
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
      scriptProcessorRef.current = scriptProcessor;

      let silenceSamples = 0;
      let totalSamples = 0;

      scriptProcessor.onaudioprocess = (event) => {
        const inputBuffer = event.inputBuffer;
        const inputData = inputBuffer.getChannelData(0);

        const buffer = new Int16Array(inputData.length);
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          const s = Math.max(-1, Math.min(1, inputData[i]));
          sum += s * s;
          buffer[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }

        (window as any).electronAPI.voice.sendChunk(buffer.buffer);

        const rms = Math.sqrt(sum / inputData.length);
        totalSamples += inputData.length;

        if (rms < 0.015) {
          silenceSamples += inputData.length;
        } else {
          silenceSamples = 0;
        }

        if (totalSamples > 12800 && silenceSamples >= 24000) {
          console.log("[Silence Detection] Silencio detectado, deteniendo grabación automáticamente.");
          void stopListening();
        }
      };

      const gainNode = audioContext.createGain();
      gainNode.gain.value = 0;

      source.connect(scriptProcessor);
      scriptProcessor.connect(gainNode);
      gainNode.connect(audioContext.destination);

      if (unsubscribeResultRef.current) unsubscribeResultRef.current();
      if (unsubscribeErrorRef.current) unsubscribeErrorRef.current();

      unsubscribeResultRef.current = (window as any).electronAPI.voice.onResult(
        (data: { text: string; isFinal: boolean }) => {
          const parsed = transcriptToPatente(data.text);
          if (parsed) {
            onRecognizedRef.current(parsed);
          }
        }
      );

      unsubscribeErrorRef.current = (window as any).electronAPI.voice.onError(
        (err: { message: string }) => {
          toast({
            title: "Error de AWS Transcribe",
            description: err.message,
            variant: "destructive",
          });
          void stopListening();
        }
      );

      setListening(true);

      timeoutRef.current = setTimeout(() => {
        void stopListening();
      }, 10000);
    } catch (err: any) {
      console.error("Fallo al iniciar grabación por voz:", err);
      toast({
        title: "Error de micrófono",
        description: `No se pudo acceder al micrófono. Detalle: ${err.message || err.name || String(err)}`,
        variant: "destructive",
      });
      setListening(false);
    }
  }, [processing, startBrowserSpeechRecognition, stopListening]);

  const toggleVoice = useCallback(async () => {
    if (processing) return;
    if (listeningRef.current) {
      await stopListening();
    } else {
      await startListening();
    }
  }, [processing, startListening, stopListening]);

  return {
    listening,
    processing,
    supported,
    startListening,
    stopListening,
    toggleVoice,
  };
}

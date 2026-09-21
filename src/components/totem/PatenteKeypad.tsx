import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Delete, Search, Mic, MicOff, AlertCircle } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { parsePatente, transcriptToPatente } from "@/lib/patente";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  error?: string | null;
  isLoading?: boolean;
};

// Teclado horizontal pensado para adultos mayores: teclas grandes,
// alto contraste, letras y números separados para evitar confusiones.
const ROW_LETTERS = [
  ["A","B","C","D","E","F","G","H","I","J"],
  ["K","L","M","N","O","P","Q","R","S","T"],
  ["U","V","W","X","Y","Z"],
];
const ROW_NUMBERS = ["1","2","3","4","5","6","7","8","9","0"];

export const PatenteKeypad = ({ value, onChange, onSubmit, error, isLoading = false }: Props) => {
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [supported, setSupported] = useState(true);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<any>(null);
  const unsubscribeResultRef = useRef<(() => void) | null>(null);
  const unsubscribeErrorRef = useRef<(() => void) | null>(null);
  const timeoutRef = useRef<any>(null);

  // Configuración del Fallback: Reconocimiento de voz local del navegador
  useEffect(() => {
    const SR: any =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      // Si el navegador no soporta Web Speech API, aún soportamos AWS Transcribe
      return;
    }
    const rec = new SR();
    rec.lang = "es-CL";
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onresult = (event: any) => {
      const alts = event.results[0];
      let best = "";
      let bestScore = -1;
      for (let i = 0; i < alts.length; i++) {
        const parsed = parsePatente(alts[i].transcript);
        // Elegir por score del parser (favorece patentes que encajan en una
        // plantilla válida); desempate por longitud de patente reconocida.
        if (
          parsed.score > bestScore ||
          (parsed.score === bestScore && parsed.patente.length > best.length)
        ) {
          bestScore = parsed.score;
          best = parsed.patente;
        }
      }
      if (best) {
        onChange(best);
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
      toast({ title: "Error de micrófono", description: "Revisa los permisos del navegador.", variant: "destructive" });
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    return () => { try { rec.abort(); } catch {} };
  }, [onChange]);

  // Limpieza al desmontar el componente
  useEffect(() => {
    return () => {
      if (unsubscribeResultRef.current) unsubscribeResultRef.current();
      if (unsubscribeErrorRef.current) unsubscribeErrorRef.current();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  const stopVoiceRecording = async () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.onaudioprocess = null;
      try { scriptProcessorRef.current.disconnect(); } catch {}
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

    try {
      await (window as any).electronAPI.voice.stop();
    } catch (err) {
      console.error("Error al detener transcripción:", err);
    }
  };

  // Iniciar reconocimiento de voz local del navegador (Fallback)
  const startBrowserSpeechRecognition = () => {
    const rec = recognitionRef.current;
    if (!rec) {
      toast({
        title: "No soportado",
        description: "Tu navegador o sistema no soporta dictado por voz local ni AWS.",
        variant: "destructive"
      });
      return;
    }
    onChange("");
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  // Activar dictado por voz (AWS Transcribe Streaming con fallbacks)
  const toggleVoice = async () => {
    if (processing) return;

    const isElectron = typeof (window as any).electronAPI !== "undefined" && typeof (window as any).electronAPI.voice !== "undefined";

    if (listening) {
      if (isElectron) {
        await stopVoiceRecording();
      } else {
        try { recognitionRef.current?.stop(); } catch {}
        setListening(false);
      }
    } else {
      onChange("");

      if (!isElectron) {
        startBrowserSpeechRecognition();
        return;
      }

      try {
        // Enviar señal de inicio al main process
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

        // Obtener permisos y stream del micrófono
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;

        // Forzar sample rate a 16000Hz (downsampling automático del navegador)
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
        audioContextRef.current = audioContext;

        const source = audioContext.createMediaStreamSource(stream);
        
        // Usamos ScriptProcessorNode para evitar problemas de CORS/protocolo file:// asociados a AudioWorklet
        const scriptProcessor = audioContext.createScriptProcessor(4096, 1, 1);
        scriptProcessorRef.current = scriptProcessor;

        let silenceSamples = 0;
        let totalSamples = 0;

        scriptProcessor.onaudioprocess = (event) => {
          const inputBuffer = event.inputBuffer;
          const inputData = inputBuffer.getChannelData(0); // Float32Array
          
          // Convertir Float32 a Int16 PCM (16-bit signed little-endian)
          const buffer = new Int16Array(inputData.length);
          let sum = 0;
          for (let i = 0; i < inputData.length; i++) {
            const s = Math.max(-1, Math.min(1, inputData[i]));
            sum += s * s;
            buffer[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
          }
          
          // Enviar chunk de audio
          (window as any).electronAPI.voice.sendChunk(buffer.buffer);
          
          // Detección de Silencio en tiempo real
          const rms = Math.sqrt(sum / inputData.length);
          totalSamples += inputData.length;

          // Umbral de silencio: 0.015
          if (rms < 0.015) {
            silenceSamples += inputData.length;
          } else {
            silenceSamples = 0; // Resetear si se detecta sonido
          }

          // 1.5 segundos de silencio continuo (24000 muestras a 16kHz)
          // Tolerancia de 0.8 segundos al inicio (12800 muestras)
          if (totalSamples > 12800 && silenceSamples >= 24000) {
            console.log("[Silence Detection] Silencio detectado, deteniendo grabación automáticamente.");
            stopVoiceRecording();
          }
        };

        const gainNode = audioContext.createGain();
        gainNode.gain.value = 0; // mantener la salida en silencio

        source.connect(scriptProcessor);
        scriptProcessor.connect(gainNode);
        gainNode.connect(audioContext.destination);

        // Suscribirse a los resultados parciales/finales de AWS
        if (unsubscribeResultRef.current) unsubscribeResultRef.current();
        if (unsubscribeErrorRef.current) unsubscribeErrorRef.current();

        unsubscribeResultRef.current = (window as any).electronAPI.voice.onResult((data: { text: string; isFinal: boolean }) => {
          const parsed = transcriptToPatente(data.text);
          if (parsed) {
            onChange(parsed);
          }
        });

        unsubscribeErrorRef.current = (window as any).electronAPI.voice.onError((err: { message: string }) => {
          toast({
            title: "Error de AWS Transcribe",
            description: err.message,
            variant: "destructive"
          });
          stopVoiceRecording();
        });

        setListening(true);

        // Detener automáticamente por seguridad a los 10 segundos
        timeoutRef.current = setTimeout(() => {
          stopVoiceRecording();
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
    }
  };

  const press = (k: string) => {
    if (k === "⌫") return onChange(value.slice(0, -1));
    if (value.replace(/[\s-]/g, "").length >= 6) return;
    onChange((value + k).toUpperCase());
  };

  return (
    <div className="flex flex-col gap-4">
      {/* ARRIBA: título */}
      <div className="text-center">
        <h1 className="text-2xl md:text-3xl font-black tracking-tight leading-tight text-white select-none">
          Digita tu <span className="text-primary">patente</span>
        </h1>
      </div>

      {/* DISPLAY Y BOTÓN DE VOZ */}
      <div className="w-full flex flex-col gap-3">
        <div className="grid grid-cols-1 md:grid-cols-[1.6fr_1fr] gap-3 items-stretch">
          {/* Display de Patente (6 casillas amarillas) */}
          <div className="bg-primary rounded-2xl p-2.5 md:p-3 flex items-center justify-between gap-2 border border-primary/20 shadow-lg">
            {Array.from({ length: 6 }).map((_, idx) => {
              const char = value[idx] || "";
              return (
                <div
                  key={idx}
                  className="flex-1 h-13 md:h-16 rounded-xl border-2 border-black/80 flex items-center justify-center bg-[#fadb42] shadow-inner"
                >
                  <span className="text-black font-sans font-black text-2xl md:text-3xl select-none">
                    {char}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Botón de Dictado por Voz */}
          {supported ? (
            <button
              onClick={toggleVoice}
              disabled={processing}
              className={[
                "flex items-center gap-4 px-4 py-3 rounded-2xl border transition text-left select-none",
                listening
                  ? "bg-primary border-primary text-black shadow-[var(--shadow-yellow)]"
                  : processing
                  ? "bg-zinc-800/80 border-zinc-700/50 text-amber-300 animate-pulse"
                  : "bg-zinc-800/80 border-zinc-700/50 text-white hover:bg-zinc-800 hover:border-zinc-650",
              ].join(" ")}
            >
              <div
                className={[
                  "h-12 w-12 rounded-full flex items-center justify-center shrink-0 transition-all duration-200",
                  listening ? "bg-black/10" : "bg-black/40",
                ].join(" ")}
              >
                <Mic className={["h-6 w-6", listening ? "text-black" : "text-white"].join(" ")} />
              </div>
              <div className="flex flex-col">
                <span
                  className={[
                    "text-[10px] font-black tracking-widest uppercase",
                    listening ? "text-black/60" : "text-white/40",
                  ].join(" ")}
                >
                  O TAMBIÉN
                </span>
                <span
                  className={[
                    "font-black tracking-tight leading-tight",
                    listening ? "text-lg md:text-xl" : "text-base md:text-lg",
                  ].join(" ")}
                >
                  {processing ? "Procesando..." : listening ? "Escuchando..." : "Decir por voz"}
                </span>
              </div>
            </button>
          ) : (
            <div className="flex items-center justify-center gap-2 text-sm text-white/40 bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3">
              <MicOff className="h-5 w-5 text-white/30" />
              <span>Dictado no disponible</span>
            </div>
          )}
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
            Limpiar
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
            Consultando patente...
          </>
        ) : (
          <>
            <Search className="h-7 w-7" />
            Buscar mi vehículo
          </>
        )}
      </button>
    </div>
  );
};


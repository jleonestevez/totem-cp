import { useEffect, useRef } from "react";

/**
 * Extrae una patente chilena válida a partir de cualquier lectura de código QR / código de barras.
 * Soporta:
 * - Patente pura: "ABCD12", "abcd12", "AA1234", "AB12CD", "BCD12", con o sin guiones/puntos
 * - URLs de ticket: "https://siga-cps.cl/ticket/ABCD12", "...?patent=ABCD12", etc.
 * - Formatos de texto con prefijo: "TICKET:ABCD12", "PATENTE: ABCD12"
 * - Objetos JSON: {"patente": "ABCD12"} o {"patent": "ABCD12"}
 */
export function extractPatenteFromScan(raw: string): string | null {
  if (!raw) return null;
  const clean = String(raw).trim();

  // 1. URL params: ?patent=... o ?patente=... o ?plate=...
  const urlParamMatch = clean.match(/(?:patente|patent|plate)=([a-zA-Z0-9-]+)/i);
  if (urlParamMatch) {
    const candidate = urlParamMatch[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (candidate.length >= 4 && candidate.length <= 6) return candidate;
  }

  // 2. URL path: .../ticket/XXXXXX o .../patente/XXXXXX
  const urlPathMatch = clean.match(/(?:\/ticket\/|\/patente\/|\/p\/)([a-zA-Z0-9-]+)/i);
  if (urlPathMatch) {
    const candidate = urlPathMatch[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (candidate.length >= 4 && candidate.length <= 6) return candidate;
  }

  // 3. JSON
  try {
    const parsed = JSON.parse(clean);
    const val = parsed.patente || parsed.patent || parsed.plate || parsed.code;
    if (typeof val === "string") {
      const candidate = val.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      if (candidate.length >= 4 && candidate.length <= 6) return candidate;
    }
  } catch {}

  // 4. Prefijo: PATENTE: XXXXXX o TICKET: XXXXXX
  const prefixMatch = clean.match(/(?:patente|patent|ticket|placa)\s*[:=]\s*([a-zA-Z0-9-]+)/i);
  if (prefixMatch) {
    const candidate = prefixMatch[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (candidate.length >= 4 && candidate.length <= 6) return candidate;
  }

  // 5. Patrones específicos de patente chilena dentro de cualquier texto
  // - 4 letras + 2 dígitos (ej: BCDF12)
  const pattern4L2D = clean.match(/([A-Za-z]{4}\s*[-.]?\s*\d{2})/);
  if (pattern4L2D) {
    return pattern4L2D[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  }

  // - 2 letras + 4 dígitos (ej: AA1234)
  const pattern2L4D = clean.match(/([A-Za-z]{2}\s*[-.]?\s*\d{4})/);
  if (pattern2L4D) {
    return pattern2L4D[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  }

  // - 2 letras + 2 dígitos + 2 letras (ej: BB12CC)
  const pattern2L2D2L = clean.match(/([A-Za-z]{2}\s*[-.]?\s*\d{2}\s*[-.]?\s*[A-Za-z]{2})/);
  if (pattern2L2D2L) {
    return pattern2L2D2L[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  }

  // - 3 letras + 2 dígitos (motos, ej: BCD12)
  const pattern3L2D = clean.match(/([A-Za-z]{3}\s*[-.]?\s*\d{2})/);
  if (pattern3L2D) {
    return pattern3L2D[1].replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  }

  // 6. Fallback: todo el string alfanumérico limpio si tiene entre 4 y 6 caracteres
  const rawClean = clean.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (rawClean.length >= 4 && rawClean.length <= 6) {
    return rawClean;
  }

  return null;
}

interface UseBarcodeScannerOptions {
  onScan: (patente: string, raw: string) => void;
  onKeyPress?: (char: string) => void;
  onBackspace?: () => void;
  onEnter?: () => void;
  enabled?: boolean;
}

/**
 * Hook global para detectar lectura de código QR / código de barras mediante escáner USB HID.
 * También permite digitación manual con teclado físico externo como apoyo.
 */
export function useBarcodeScanner({
  onScan,
  onKeyPress,
  onBackspace,
  onEnter,
  enabled = true,
}: UseBarcodeScannerOptions) {
  const bufferRef = useRef<string>("");
  const lastKeyTimeRef = useRef<number>(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Si el foco está en un campo de texto (ej: modal de login o PIN de administrador), no interceptar
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isInput) return;

      const now = performance.now();
      const timeDiff = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Si ha pasado más de 250ms desde la última tecla, reiniciar buffer (nuevo escaneo o nueva palabra)
      if (timeDiff > 250) {
        bufferRef.current = "";
      }

      // 1. Tecla Enter (enviada al final de la lectura por casi todos los lectores QR/barras)
      if (e.key === "Enter") {
        e.preventDefault();
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }

        const raw = bufferRef.current.trim();
        bufferRef.current = "";

        if (raw.length >= 4) {
          const patent = extractPatenteFromScan(raw);
          if (patent) {
            onScan(patent, raw);
            return;
          }
        }

        onEnter?.();
        return;
      }

      // 2. Tecla Backspace (borrado manual)
      if (e.key === "Backspace") {
        bufferRef.current = bufferRef.current.slice(0, -1);
        if (timeDiff > 100) {
          onBackspace?.();
        }
        return;
      }

      // 3. Caracteres individuales
      if (e.key.length === 1) {
        bufferRef.current += e.key;

        // Si la digitación es manual y lenta (> 80ms entre teclas)
        if (timeDiff > 80) {
          const upper = e.key.toUpperCase();
          if (/^[A-Z0-9]$/.test(upper)) {
            onKeyPress?.(upper);
          }
        }

        // Timer de respaldo para lectores configurados sin sufijo Enter
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => {
          const raw = bufferRef.current.trim();
          if (raw.length >= 4) {
            const patent = extractPatenteFromScan(raw);
            if (patent) {
              onScan(patent, raw);
            }
          }
          bufferRef.current = "";
        }, 120);
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [enabled, onScan, onKeyPress, onBackspace, onEnter]);
}


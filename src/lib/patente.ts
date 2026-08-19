/**
 * Parser inteligente de patentes chilenas a partir de texto ASR (dictado por voz).
 *
 * Nivel 1 — Validación por plantilla de formato:
 *   - Vieja:  BBBB11   ([A-Z]{4}[0-9]{2})
 *   - Nueva:  BB·11·BB ([A-Z]{2}[0-9]{2}[A-Z]{2})
 *
 * Nivel 2 — Candidatos múltiples con pesos de confusión fonética:
 *   be/ve/uve (B↔V, homófonos en Chile), ce/ese/zeta (C↔S↔Z), jota/ge (J↔G),
 *   eme/ene (M↔N), cu/ka (Q↔K), de/te (D↔T), ye/i/igriega (Y↔I) y números
 *   ambiguos (dos/doce). Se genera un beam search sobre la secuencia de tokens
 *   y se puntúa cada candidato contra las plantillas: encajar en un formato
 *   válido multiplica el score, no encajar lo hunde (×0.15).
 *
 * El resultado devuelve el mejor candidato + alternativas ordenadas, de modo
 * que el caller puede mostrar opciones de confirmación al usuario.
 */

export type Plantilla = "vieja" | "nueva";

export interface PatenteCandidato {
  /** Patente de hasta 6 caracteres, uppercase, sin separadores. */
  patente: string;
  /** Score 0..1: producto de pesos de tokens × factor de plantilla. */
  score: number;
  plantilla: Plantilla | null;
}

export interface PatenteParseResult {
  patente: string;
  /** Con separador según plantilla: "GBXH12" (vieja) | "GB-12-HF" (nueva). */
  formatted: string;
  plantilla: Plantilla | null;
  score: number;
  /** Top 5 candidatos ordenados por score descendente. */
  candidates: PatenteCandidato[];
}

const PLANTILLA_VIEJA = /^[A-Z]{4}[0-9]{2}$/;
const PLANTILLA_NUEVA = /^[A-Z]{2}[0-9]{2}[A-Z]{2}$/;

const MAX_CHARS = 6;
const BEAM_WIDTH = 64;

/** Palabras de relleno / ambiente que el ASR puede captar y deben ignorarse. */
export const NOISE_WORDS = new Set([
  "mi", "mis", "el", "la", "los", "las", "un", "una", "es", "son",
  "patente", "patentes", "vehiculo", "vehículo", "auto", "autos",
  "coche", "carro", "tótem", "totem", "buscar", "busco", "ingresar",
  "ingresa", "ingreso", "hola", "buenos", "días", "dias", "tardes",
  "noches", "por", "favor", "del", "para", "con", "que",
  "diga", "digo", "dice", "dijo", "letra", "letras", "numero", "números",
  "deletrea", "deletreo", "listo", "gracias", "perfecto", "bien",
  "hoy", "día", "dia", "ya", "ok", "okay",
]);

interface Candidato {
  ch: string;
  peso: number;
}

const LETRA = (ch: string, peso = 1): Candidato => ({ ch, peso });

/**
 * Mapeo token hablado → candidatos (char, peso).
 * Los pesos modelan confusiones fonéticas del español chileno: el par
 * homófono be/ve queda casi empatado (52/48) porque el ASR no distingue;
 * el resto favorece la lectura canónica del token.
 */
const TOKEN: Record<string, Candidato[]> = {
  // Números
  cero: [LETRA("0")], uno: [LETRA("1")],
  dos: [LETRA("2"), LETRA("12", 0.3)], // "doce" mal segmentado
  doce: [LETRA("12"), LETRA("2", 0.3)],
  tres: [LETRA("3")], cuatro: [LETRA("4")], cinco: [LETRA("5")],
  seis: [LETRA("6")], siete: [LETRA("7")], ocho: [LETRA("8")], nueve: [LETRA("9")],
  // Alfabeto fonético NATO
  alfa: [LETRA("A")], bravo: [LETRA("B")], charlie: [LETRA("C")], delta: [LETRA("D")],
  echo: [LETRA("E")], foxtrot: [LETRA("F")], golf: [LETRA("G")], hotel: [LETRA("H")],
  india: [LETRA("I")], juliet: [LETRA("J")], kilo: [LETRA("K")], lima: [LETRA("L")],
  mike: [LETRA("M")], november: [LETRA("N")], oscar: [LETRA("O")], papa: [LETRA("P")],
  quebec: [LETRA("Q")], romeo: [LETRA("R")], sierra: [LETRA("S")], tango: [LETRA("T")],
  uniform: [LETRA("U")], victor: [LETRA("V")], whiskey: [LETRA("W")], xray: [LETRA("X")],
  yankee: [LETRA("Y")], zulu: [LETRA("Z")],
  // Nombres griegos de uso coloquial en Chile para B y G
  beta: [LETRA("B")],
  gamma: [LETRA("G")],
  // Abecedario español + confusiones fonéticas
  be: [LETRA("B", 0.52), LETRA("V", 0.48)],
  ve: [LETRA("V", 0.52), LETRA("B", 0.48)],
  uve: [LETRA("V", 0.52), LETRA("B", 0.48)],
  ce: [LETRA("C", 0.7), LETRA("S", 0.2), LETRA("Z", 0.1)],
  ese: [LETRA("S", 0.7), LETRA("C", 0.2), LETRA("Z", 0.1)],
  zeta: [LETRA("Z", 0.7), LETRA("S", 0.2), LETRA("C", 0.1)],
  de: [LETRA("D", 0.85), LETRA("T", 0.15)],
  te: [LETRA("T", 0.85), LETRA("D", 0.15)],
  efe: [LETRA("F")],
  ge: [LETRA("G", 0.8), LETRA("J", 0.2)],
  jota: [LETRA("J", 0.8), LETRA("G", 0.2)],
  hache: [LETRA("H")],
  i: [LETRA("I", 0.75), LETRA("Y", 0.25)],
  ye: [LETRA("Y", 0.75), LETRA("I", 0.25)],
  igriega: [LETRA("Y", 0.75), LETRA("I", 0.25)],
  ka: [LETRA("K", 0.8), LETRA("Q", 0.2)],
  cu: [LETRA("Q", 0.8), LETRA("K", 0.2)],
  ele: [LETRA("L")],
  eme: [LETRA("M", 0.85), LETRA("N", 0.15)],
  ene: [LETRA("N", 0.85), LETRA("M", 0.15)],
  pe: [LETRA("P")],
  ere: [LETRA("R")],
  erre: [LETRA("R")],
  dobleve: [LETRA("W")],
  equis: [LETRA("X")],
};

function normalizarTexto(raw: string): string {
  let lower = raw.toLowerCase().trim();
  // Letras compuestas españolas que el ASR separa en varias palabras
  lower = lower.replace(/doble\s+ve|uve\s+doble/g, "dobleve");
  lower = lower.replace(/i\s+griega/g, "igriega");
  return lower;
}

/**
 * Convierte el texto ASR en una lista de candidatos por token.
 * Cada token produce 1..N candidatos (char, peso). Los tokens desconocidos se
 * expanden char a char con peso bajo: una patente deletreada corrida
 * ("gbxh12") se detecta y puntúa alto; las alucinaciones del ASR quedan con
 * score residual que nunca gana frente a un deletreo limpio.
 */
function tokenizar(raw: string): Candidato[][] {
  const lower = normalizarTexto(raw);
  const tokens = lower.split(/[\s,.\-;:!?¿¡()]+/).filter(Boolean);
  const resultado: Candidato[][] = [];

  for (const t of tokens) {
    if (NOISE_WORDS.has(t)) continue;

    const mapa = TOKEN[t];
    if (mapa) {
      resultado.push(mapa);
      continue;
    }

    // Letra o dígito suelto (el ASR deletrea directo: "g b x h 1 2")
    if (/^[a-z0-9]$/.test(t)) {
      resultado.push([{ ch: t.toUpperCase(), peso: 1 }]);
      continue;
    }

    // Palabra desconocida: ¿patente dicha corrida, número, grupo deletreado
    // o alucinación del ASR?
    const chars = t.replace(/[^a-z0-9]/g, "");
    if (!chars) continue;

    const up = chars.toUpperCase();
    if (up.length === MAX_CHARS && (PLANTILLA_VIEJA.test(up) || PLANTILLA_NUEVA.test(up))) {
      // "GBXH12" / "GB12HF" dichos de corrido: señal fuerte, peso pleno
      resultado.push([{ ch: up, peso: 1 }]);
      continue;
    }

    // Número hablado como dígitos ("12"): señal confiable del ASR
    if (/^\d+$/.test(chars)) {
      resultado.push([{ ch: up, peso: 1 }]);
      continue;
    }

    // Resto: candidato multi-char con peso según longitud. Los grupos cortos
    // deletreados corridos ("gb", "xh") se recuperan con peso moderado; las
    // alucinaciones largas quedan con score residual que nunca gana frente a
    // un deletreo limpio.
    const peso = chars.length <= 3 ? 0.4 : 0.12;
    resultado.push([{ ch: up, peso }]);
  }

  return resultado;
}

/**
 * Beam search sobre la secuencia de tokens. Mantiene los BEAM_WIDTH estados
 * con mejor score acumulado; corta ramas que excedan 6 caracteres. Si un token
 * no cabe en un estado, el estado se conserva tal cual (token sobrante).
 */
function beamSearch(tokenCands: Candidato[][]): { chars: string; score: number }[] {
  let beam: { chars: string; score: number }[] = [{ chars: "", score: 1 }];

  for (const cands of tokenCands) {
    const next: { chars: string; score: number }[] = [];

    for (const estado of beam) {
      let expandido = false;
      for (const c of cands) {
        if (estado.chars.length + c.ch.length > MAX_CHARS) continue;
        next.push({ chars: estado.chars + c.ch, score: estado.score * c.peso });
        expandido = true;
      }
      if (!expandido) next.push(estado); // token que no cabe: se ignora
    }

    next.sort((a, b) => b.score - a.score);
    beam = next.slice(0, BEAM_WIDTH);
    if (beam.length === 0) break;
  }

  return beam;
}

/** Parseo completo: beam search + puntuación contra plantillas. */
export function parsePatente(raw: string): PatenteParseResult {
  const secuencias = beamSearch(tokenizar(raw));

  const candidatos: PatenteCandidato[] = secuencias.map((s) => {
    let plantilla: Plantilla | null = null;
    if (PLANTILLA_VIEJA.test(s.chars)) plantilla = "vieja";
    else if (PLANTILLA_NUEVA.test(s.chars)) plantilla = "nueva";

    // Encajar en una plantilla válida es la señal más fuerte que tenemos:
    // multiplica el score; no encajar lo hunde para que las secuencias
    // parciales (dictado en curso) no compitan con una patente completa.
    const score = s.score * (plantilla ? 1 : 0.15);
    return { patente: s.chars, score, plantilla };
  });

  candidatos.sort((a, b) => b.score - a.score);
  const top = candidatos.slice(0, 5);
  const mejor: PatenteCandidato = top[0] ?? { patente: "", score: 0, plantilla: null };

  let formatted = mejor.patente;
  if (mejor.plantilla === "nueva" && mejor.patente.length === MAX_CHARS) {
    formatted = `${mejor.patente.slice(0, 2)}-${mejor.patente.slice(2, 4)}-${mejor.patente.slice(4)}`;
  }

  return {
    patente: mejor.patente,
    formatted,
    plantilla: mejor.plantilla,
    score: mejor.score,
    candidates: top,
  };
}

/** Wrapper de compatibilidad: devuelve solo la patente (string vacío si nada). */
export function transcriptToPatente(raw: string): string {
  return parsePatente(raw).patente;
}

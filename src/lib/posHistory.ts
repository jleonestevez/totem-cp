import { PosResult } from "@/components/totem/PagoScreen";

export interface HistoryCheckResult {
  status: "approved" | "cancelled" | "other" | "none";
  posResult?: PosResult;
  entry?: any;
}

/**
 * Consulta el historial del terminal POS vía GET_HISTORY
 * y verifica si existe una transacción aprobada o cancelada dentro de los últimos 20 minutos
 * correspondiente al código previo o a la patente del vehículo.
 */
export async function checkPosHistory(
  previousCode?: string,
  patente?: string
): Promise<HistoryCheckResult> {
  const api = (window as any).electronAPI?.pos;
  if (!api?.getHistory) {
    console.warn("[posHistory] electronAPI.pos.getHistory no está disponible");
    return { status: "none" };
  }

  try {
    console.log(`[posHistory] Consultando GET_HISTORY para code="${previousCode || ''}" patente="${patente || ''}"...`);
    const historyRes = await api.getHistory();
    console.log("[posHistory] Respuesta recibida de GET_HISTORY:", historyRes);

    const now = Date.now();
    const MAX_AGE_MS = 20 * 60 * 1000; // Margen de 20 minutos respecto a fecha actual
    const cleanPatent = (patente || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();

    if (historyRes && Array.isArray(historyRes.history)) {
      // Ordenar por timestamp descendente para evaluar la más reciente primero
      const sortedHistory = [...historyRes.history].sort(
        (a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)
      );

      const matched = sortedHistory.find((entry: any) => {
        const entryCode = String(
          entry.PARTNER_CODE || 
          entry.partner_code || 
          entry.result?.PARTNER_CODE || 
          entry.mappedResult?.operationNumber || 
          ""
        ).toUpperCase();

        const matchesCode = Boolean(previousCode && entryCode === previousCode.toUpperCase());
        const matchesPlate = Boolean(cleanPatent && entryCode.includes(cleanPatent));

        if (!matchesCode && !matchesPlate) return false;

        // 1. Coincidencia exacta con el partner_code de la sesión activa:
        if (matchesCode) {
          console.log(`[posHistory] ✅ Coincidencia exacta por previousCode="${previousCode}".`);
          return true;
        }

        // 2. Coincidencia por patente:
        // El partner_code generado por el tótem tiene el formato TOTEM-{patente}-{Date.now()}.
        const codeTsMatch = entryCode.match(/(\d{12,14})$/);
        if (codeTsMatch) {
          const codeTs = Number(codeTsMatch[1]);
          if (codeTs > 0 && Math.abs(now - codeTs) <= MAX_AGE_MS) {
            console.log(`[posHistory] ✅ Coincidencia por patente dentro de 20 min (timestamp en código: ${codeTs}).`);
            return true;
          }
        }

        // 3. Fallback: verificar el timestamp nativo reportado por el terminal POS
        const ts = Number(entry.timestamp || 0);
        if (ts > 0 && Math.abs(now - ts) <= MAX_AGE_MS) {
          console.log(`[posHistory] ✅ Coincidencia por patente dentro de 20 min (timestamp POS: ${ts}).`);
          return true;
        }

        console.log(`[posHistory] Transacción con patente coincide pero fuera de margen de 20 min (entryCode: ${entryCode}, ts: ${ts}, now: ${now})`);
        return false;
      });

      if (matched) {
        console.log(`[posHistory] Entrada coincidente encontrada (status: ${matched.status}):`, matched);
        const resultCode = String(matched.result?.RESULT_CODE ?? matched.mappedResult?.responseCode ?? "").trim();
        const isApproved = matched.status === "approved" || 
                           resultCode === "00" || 
                           resultCode === "01" || 
                           resultCode === "0" || 
                           matched.mappedResult?.responseCode === "00";

        if (isApproved) {
          const posResult = (matched.mappedResult || matched.result) as PosResult;
          console.log("[posHistory] ✅ Transacción verificada como APROBADA en historial:", posResult);
          return {
            status: "approved",
            posResult,
            entry: matched,
          };
        }
        if (matched.status === "cancelled") {
          return {
            status: "cancelled",
            entry: matched,
          };
        }
        return {
          status: "other",
          entry: matched,
        };
      } else {
        console.log("[posHistory] No se encontró ninguna transacción dentro de los 20 min que coincida.");
      }
    }
  } catch (err) {
    console.warn("[posHistory] Error al consultar historial del POS:", err);
  }

  return { status: "none" };
}

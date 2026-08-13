// Central Parking tarifa simulada
// Primeros 15 minutos: cortesía $0
// Tramo 16-60 min: $80 / min
// Después de 60 min: $50 / min
// Tope diario: $12.000

export const TARIFA = {
  cortesiaMin: 15,
  tramo1MinMax: 60,
  precioTramo1: 80,
  precioTramo2: 50,
  topeDiario: 12000,
};

export function calcularMinutos(ingreso: Date, ahora: Date = new Date()) {
  return Math.max(0, Math.ceil((ahora.getTime() - ingreso.getTime()) / 60000));
}

export function calcularMonto(minutos: number) {
  if (minutos <= TARIFA.cortesiaMin) return 0;
  const m1 = Math.min(minutos, TARIFA.tramo1MinMax) - TARIFA.cortesiaMin;
  const m2 = Math.max(0, minutos - TARIFA.tramo1MinMax);
  const total = m1 * TARIFA.precioTramo1 + m2 * TARIFA.precioTramo2;
  return Math.min(total, TARIFA.topeDiario);
}

export function formatCLP(n: number) {
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatDuracion(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return `${h}h ${m}min`;
}

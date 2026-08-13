export type Vehicle = {
  patente: string;
  marca: string;
  modelo: string;
  color: string;
  ingreso: Date; // entry timestamp
  ubicacion: string;
};

// Demo vehicles. The "ingreso" is computed as N minutes ago so the
// totem can show realistic stay durations.
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

export const DEMO_VEHICLES: Vehicle[] = [
  { patente: "HPKR-48", marca: "Toyota",     modelo: "Yaris",   color: "Blanco", ingreso: minutesAgo(47),  ubicacion: "N2 - A14" },
  { patente: "BBCD-45", marca: "Hyundai",    modelo: "Tucson",  color: "Gris",   ingreso: minutesAgo(125), ubicacion: "N1 - B07" },
  { patente: "RGTS-88", marca: "Chevrolet",  modelo: "Sail",    color: "Rojo",   ingreso: minutesAgo(15),  ubicacion: "N3 - C22" },
  { patente: "PQRS-10", marca: "Kia",        modelo: "Sportage",color: "Negro",  ingreso: minutesAgo(212), ubicacion: "N2 - D03" },
  { patente: "XYZW-77", marca: "Mazda",      modelo: "CX-5",    color: "Azul",   ingreso: minutesAgo(72),  ubicacion: "N1 - A02" },
];

export const findByPatente = (raw: string): Vehicle | undefined => {
  const norm = raw.replace(/[\s-]/g, "").toUpperCase();
  return DEMO_VEHICLES.find(
    (v) => v.patente.replace("-", "").toUpperCase() === norm
  );
};

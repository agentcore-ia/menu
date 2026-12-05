// Calles que la gente nombra distinto que el mapa.
//
// Caso real (4/12/2026, Gelatiamo): en Chivilcoy todos dicen "Pintos" o "General Pintos", pero en
// OpenStreetMap (y en las puertas guardadas, puertas_osm) la calle es "General Pinto". El cotizador
// exige que el resultado del mapa nombre la calle escrita, asi que "Pintos 372" no se ubicaba nunca
// y Mapbox traia "General Pintos 243" de Chacabuco o de Villa Insuperable.
//
// Antes de buscar en los mapas, el nombre que dice la gente se cambia por el del mapa. Solo la
// calle, solo en esa ciudad; el resto de lo escrito (altura, depto) queda igual.
//
// Gemelo: Dashboard-agentcore/frontend/lib/callesConOtroNombre.ts. Sumar casos en los dos.
//
//   node --test shared/callesConOtroNombre.test.mjs

const POR_CIUDAD = {
  chivilcoy: [
    // "Pintos 372", "Gral. Pintos 243", "General Pintos 575", "Pinto 530"
    { dicen: /^\s*(?:(?:general|gral|grl|gen)\.?\s+)?pintos?(?=\s|,|$)/i, mapa: "General Pinto" },
  ],
};

function clave(ciudad) {
  return String(ciudad ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** La direccion con la calle como la conoce el mapa. Si no hay alias para esa calle, tal cual. */
export function conNombreDelMapa(direccion, ciudad) {
  const texto = String(direccion ?? "");
  const alias = POR_CIUDAD[clave(ciudad)];
  if (!alias) return texto;
  for (const a of alias) {
    if (a.dicen.test(texto)) return texto.replace(a.dicen, a.mapa);
  }
  return texto;
}

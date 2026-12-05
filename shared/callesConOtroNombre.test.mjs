import { test } from "node:test";
import assert from "node:assert/strict";
import { conNombreDelMapa } from "./callesConOtroNombre.js";

test("Pintos de Chivilcoy es General Pinto en el mapa", () => {
  assert.equal(conNombreDelMapa("Pintos 372", "Chivilcoy"), "General Pinto 372");
  assert.equal(conNombreDelMapa("general pintos 243", "Chivilcoy"), "General Pinto 243");
  assert.equal(conNombreDelMapa("Gral. Pintos 575 dpto 2", "chivilcoy"), "General Pinto 575 dpto 2");
  assert.equal(conNombreDelMapa("Gral Pinto 1103", "Chivilcoy"), "General Pinto 1103");
  assert.equal(conNombreDelMapa("pinto 530", "Chivilcoy"), "General Pinto 530");
});

test("no toca otras calles ni otras ciudades", () => {
  assert.equal(conNombreDelMapa("Pintos 372", "Chacabuco"), "Pintos 372");
  assert.equal(conNombreDelMapa("Pintos 372", null), "Pintos 372");
  assert.equal(conNombreDelMapa("Pintoresca 100", "Chivilcoy"), "Pintoresca 100");
  assert.equal(conNombreDelMapa("Los Pinos 20", "Chivilcoy"), "Los Pinos 20");
  assert.equal(conNombreDelMapa("Saavedra 50 esq Pintos", "Chivilcoy"), "Saavedra 50 esq Pintos");
});

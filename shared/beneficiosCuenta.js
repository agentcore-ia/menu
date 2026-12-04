// El servidor habilita la contingencia sin marcar el teléfono como verificado.
export function cuentaPuedeUsarBeneficios(cliente) {
  return Boolean(cliente && (cliente.telefonoVerificado !== false || cliente.beneficiosHabilitados === true))
}

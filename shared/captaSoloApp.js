// Locales con delivery PROPIO que salen igual en capta.ar (Sabor a Pampa, Lo de Toto).
//
// Pedido del dueño (4/12/2026): "solamente los pedidos que entran por capta.ar lo repartimos
// nosotros, los pedidos de su menu y los que cargan ellos lo reparten ellos".
//
// Se marca con `_settings.captaSoloApp === true` y SIN deliveryCapta: para su panel, su menu,
// su agente y sus pedidos manuales el local sigue exactamente igual. Solo el pedido que entra
// por la app (desde_vitrina) se trata como uno de Capta Delivery: precio del envio con las
// zonas de Capta (`_settings.deliveryZonesApp`, las copia el panel al guardar las zonas) y
// envio a cargo de los repartidores de Capta.
//
// Gemelo: Dashboard-agentcore/frontend/lib/captaSoloApp.ts.

export function captaSoloApp(ajustes) {
  return ajustes?.captaSoloApp === true && ajustes?.deliveryCapta !== true
}

/** Las zonas de Capta guardadas en el local para los pedidos de la app. */
export function zonasDeLaApp(ajustes) {
  return Array.isArray(ajustes?.deliveryZonesApp)
    ? ajustes.deliveryZonesApp.filter((z) => z && z.active !== false && Array.isArray(z.polygon) && z.polygon.length >= 3)
    : []
}

/**
 * Los horarios con los que se cotiza y se crea ESTE pedido. Si entra por la app y el local es de
 * los "solo app", se lo mira como un local de Capta Delivery. En cualquier otro caso, tal cual.
 */
/**
 * Local de Capta Delivery que regala el envio en SU menu pero no en capta.ar: en la app el envio
 * lo paga siempre el cliente (Milkey, 14/12: "solo para los pedidos que se realicen a traves de
 * capta.ar"). `_settings.captaAppEnvioCliente === true`. Gemelo de la base:
 * pedidos_envio_a_cargo_local / pedidos_envio_capta_obligatorio (con desde_vitrina).
 */
export function envioClienteEnLaApp(ajustes) {
  return ajustes?.deliveryCapta === true && ajustes?.captaAppEnvioCliente === true
}

export function horariosDelPedido(horarios, desdeVitrina) {
  const st = horarios && typeof horarios === 'object' ? horarios._settings : null
  if (desdeVitrina === true && envioClienteEnLaApp(st)) {
    return { ...horarios, _settings: { ...st, captaEnvioPagaElLocal: false, captaEnvioGratisDesde: null } }
  }
  if (desdeVitrina !== true || !captaSoloApp(st)) return horarios
  const zonas = zonasDeLaApp(st)
  return {
    ...horarios,
    _settings: {
      ...st,
      deliveryCapta: true,
      deliveryZones: zonas,
      deliveryZonesEnabled: zonas.length > 0,
      deliveryZonesFuente: 'capta',
      // El envio lo pone Capta: lo que el local regala o cobra en su delivery no aplica aca.
      captaEnvioPagaElLocal: false,
      captaEnvioGratisDesde: null,
      // Programados: lo que el local eligio para su menu, sin el "prendido por defecto" de Capta.
      aceptaProgramados: st.aceptaProgramados === true,
    },
  }
}

/**
 * El menu que ve el cliente que viene de capta.ar: las zonas y el envio de Capta en vez de los
 * del local. Fuera de la app, o en cualquier otro local, el menu tal cual.
 */
export function menuParaLaApp(menu, desdeVitrina) {
  if (menu && desdeVitrina === true && menu.envioClienteEnLaApp === true) {
    return {
      ...menu,
      businessHours: horariosDelPedido(menu.businessHours, true),
      deliveryZones: Array.isArray(menu.deliveryZonesConEnvio) ? menu.deliveryZonesConEnvio : menu.deliveryZones,
      deliveryFee: Number(menu.deliveryFeeConEnvio ?? menu.deliveryFee ?? 0),
      envioGratis: false,
      envioGratisDesde: 0,
    }
  }
  if (!menu || desdeVitrina !== true || menu.captaSoloApp !== true) return menu
  const zonas = Array.isArray(menu.deliveryZonesApp) ? menu.deliveryZonesApp : []
  return {
    ...menu,
    businessHours: horariosDelPedido(menu.businessHours, true),
    deliveryZones: zonas,
    deliveryZonesEnabled: zonas.length > 0,
    envioGratis: false,
  }
}

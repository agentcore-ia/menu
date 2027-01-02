// Sliders y precios exclusivos de la app. El precio habitual del negocio no se modifica.
export const SLIDERS_INICIALES = [{ id: 'lanzamiento', titulo: 'OFERTAS DE LANZAMIENTO', activo: true, productos: [] }]
export const UUID_PRODUCTO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const limite = (v, max = 1000000) => Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) <= max ? Number(v) : null

export function normalizarSliders(crudo) {
  const vistos = new Set()
  return (Array.isArray(crudo) ? crudo : SLIDERS_INICIALES).slice(0, 12).flatMap((s) => {
    const id = String(s?.id ?? '').slice(0, 40)
    if (id === 'navidad') return [] // Campaña de fin de año finalizada.
    const titulo = String(s?.titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(id) || !titulo || vistos.has(id)) return []
    vistos.add(id)
    const ids = new Set()
    const productos = (Array.isArray(s.productos) ? s.productos : []).slice(0, 30).flatMap((p) => {
      const productoId = String(p?.productoId ?? '').toLowerCase()
      if (!UUID_PRODUCTO.test(productoId) || ids.has(productoId)) return []
      ids.add(productoId)
      const precio = p.precio === null || p.precio === undefined || p.precio === '' ? null : Number(p.precio)
      if (precio !== null && (!Number.isInteger(precio) || precio <= 0 || precio > 100000000)) return []
      const porcentaje = p.porcentaje === null || p.porcentaje === undefined || p.porcentaje === '' ? null : Number(p.porcentaje)
      if (porcentaje !== null && (!Number.isFinite(porcentaje) || porcentaje <= 0 || porcentaje > 99.99 || precio !== null)) return []
      const limites = Object.fromEntries(['limiteClientes', 'limiteDiario', 'maxPorPedido'].flatMap((k) => limite(p[k], k === 'maxPorPedido' ? 999 : 1000000) ? [[k, Number(p[k])]] : []))
      return [{ productoId, precio, ...(porcentaje !== null ? { porcentaje: Math.round(porcentaje * 100) / 100 } : {}), ...(p.sinComision === true ? { sinComision: true } : {}), ...limites, ...(UUID_PRODUCTO.test(p.campaniaId || '') ? { campaniaId: p.campaniaId.toLowerCase() } : {}) }]
    })
    return [{ id, titulo, activo: s.activo !== false, productos }]
  })
}

export function limitesDeLanzamiento(sliders) {
  return new Map(normalizarSliders(sliders).filter((s) => s.id === 'lanzamiento' && s.activo)
    .flatMap((s) => s.productos.filter((p) => (p.precio !== null || p.porcentaje != null) && (p.limiteClientes || p.limiteDiario || p.maxPorPedido)).map((p) => [p.productoId, p])))
}

export function validarMaximoDeLanzamiento(items, sliders) {
  const cantidades = new Map()
  for (const p of items || []) cantidades.set(String(p.productId), (cantidades.get(String(p.productId)) || 0) + Number(p.quantity || 0))
  for (const [id, p] of limitesDeLanzamiento(sliders)) if (p.maxPorPedido && cantidades.get(id) > p.maxPorPedido) {
    const error = new Error(`Esta promoción permite hasta ${p.maxPorPedido} unidades por pedido.`)
    error.code = 'CAPTA_PROMO_MAXIMO'; error.statusCode = 409; throw error
  }
}

export function aplicarCuposAlMenu(menu, cupos) {
  const idsMenu = new Set([...(menu.categories || []).flatMap((c) => c.items || []), ...(menu.cartAddonItems || []), ...(menu.cartBeverageItems || [])].map((p) => String(p.productId || p.id)))
  const porId = new Map((cupos || []).filter((c) => idsMenu.has(c.producto_id)).map((c) => [c.producto_id, c]))
  const cambiar = (p) => {
    const c = porId.get(String(p.productId || p.id))
    if (!c) return p
    const max = c.agotado ? 0 : c.max_por_pedido || null
    return { ...p, promoAgotada: c.agotado === true,
      availableForOrder: c.agotado ? false : p.availableForOrder,
      maxQuantity: max == null ? p.maxQuantity : Math.min(typeof p.maxQuantity === 'number' ? p.maxQuantity : Infinity, max),
      maxPromoPorPedido: c.max_por_pedido || null }
  }
  return { ...menu, tieneCuposLanzamiento: porId.size > 0, categories: (menu.categories || []).map((c) => ({ ...c, items: (c.items || []).map(cambiar) })),
    cartAddonItems: (menu.cartAddonItems || []).map(cambiar), cartBeverageItems: (menu.cartBeverageItems || []).map(cambiar) }
}

export function preciosDeSliders(sliders, diaria = null) {
  productosSinComisionDeSliders(sliders)
  const precios = new Map()
  for (const s of normalizarSliders(sliders)) {
    if (!s.activo) continue
    for (const p of s.productos) if (p.precio !== null || p.porcentaje != null) {
      const oferta = p.porcentaje != null ? { porcentaje: p.porcentaje } : p.precio
      if (precios.has(p.productoId) && JSON.stringify(precios.get(p.productoId)) !== JSON.stringify(oferta)) throw new Error('Un producto tiene descuentos distintos en dos sliders.')
      precios.set(p.productoId, oferta)
    }
  }
  if (diaria) precios.set(diaria.productoId, {
    precioDiario: diaria.precio,
    ofertaAnterior: precios.get(diaria.productoId),
  })
  return precios
}

export const MENSAJE_LANZAMIENTO_NO_ACUMULABLE = 'Las ofertas de lanzamiento no suman puntos ni son acumulables con cupones, premios o canjes de puntos. Usá tus beneficios en un pedido sin estas promociones.'

export function validarBeneficiosDeLanzamiento(payload, sliders) {
  const solicitaBeneficio = String(payload.cuponCapta || '').trim() || String(payload.codigoDescuento || '').trim()
    || Number(payload.puntosCapta) > 0 || (Array.isArray(payload.redemptions) && payload.redemptions.length > 0)
  if (solicitaBeneficio && pedidoConPromosLanzamiento(payload.items, sliders)) {
    const error = new Error(MENSAJE_LANZAMIENTO_NO_ACUMULABLE)
    error.code = 'BENEFICIO_NO_ACUMULABLE'
    error.statusCode = 422
    throw error
  }
}

/** El origen del premio se verifica contra la cuenta; las promociones salen de la configuración del servidor. */
export function idsDePromosLanzamiento(sliders) {
  return new Set(normalizarSliders(sliders)
    .filter((s) => s.id === 'lanzamiento' && s.activo)
    .flatMap((s) => s.productos.filter((p) => p.precio !== null || p.porcentaje != null).map((p) => p.productoId)))
}

export function productoVisibleEnCanal(producto, { app = false, sliders = [] } = {}) {
  if (producto.capta_launch_exclusive !== true) return producto.available !== false
  return app && idsDePromosLanzamiento(sliders).has(String(producto.id).toLowerCase())
}

export function pedidoConPromosLanzamiento(items, sliders) {
  const ids = idsDePromosLanzamiento(sliders)
  return (items || []).some((p) => Number(p.quantity) > 0 && ids.has(String(p.productId || '').toLowerCase()))
}

/** Regla fijada por el servidor al comprar; no depende de etiquetas del navegador ni de cambios futuros del slider. */
export function puntosDeOfertas(items, sliders) {
  const ids = idsDePromosLanzamiento(sliders)
  let subtotal = 0
  let subtotalSinPuntos = 0
  for (const p of items || []) {
    const importe = Number(p.unitPrice) * Number(p.quantity)
    if (!Number.isFinite(importe) || importe <= 0) continue
    subtotal += importe
    if (ids.has(String(p.productId || '').toLowerCase())) subtotalSinPuntos += importe
  }
  return subtotalSinPuntos > 0 ? { version: 1, subtotalSinPuntos, subtotal } : null
}

/** Una misma oferta activa tiene una sola regla de comisión, aunque aparezca en dos tiras. */
export function productosSinComisionDeSliders(sliders) {
  const reglas = new Map()
  for (const s of normalizarSliders(sliders)) {
    if (!s.activo) continue
    for (const p of s.productos) {
      const exento = p.sinComision === true
      if (reglas.has(p.productoId) && reglas.get(p.productoId) !== exento) throw new Error('Un producto tiene comisiones distintas en dos sliders.')
      reglas.set(p.productoId, exento)
    }
  }
  return new Set([...reglas].filter(([, exento]) => exento).map(([id]) => id))
}

/** Se guarda en el pedido: los cambios posteriores del slider no alteran su liquidación. */
export function comisionDeOfertas(items, sliders, baseComisionable) {
  const exentos = productosSinComisionDeSliders(sliders)
  let subtotal = 0
  let subtotalExento = 0
  for (const p of items) {
    const importe = Number(p.unitPrice) * Number(p.quantity)
    if (!Number.isFinite(importe) || importe <= 0) continue
    subtotal += importe
    if (exentos.has(String(p.productId || ''))) subtotalExento += importe
  }
  if (!(subtotalExento > 0 && subtotal > 0)) return null
  const base = Math.max(0, Number(baseComisionable) || 0)
  // Los descuentos generales y recargos se distribuyen entre las líneas del pedido.
  const baseExenta = Math.min(base, Math.round(base * subtotalExento / subtotal))
  return { version: 1, baseExenta, subtotalExento, subtotal }
}

/** Precio final en pesos: los porcentajes siguen el precio habitual vigente. Extras aparte. */
export function precioConOferta(habitual, oferta, exclusivo = false) {
  const base = Number(habitual)
  if (!Number.isFinite(base) || base <= 0) return 0
  if (oferta && typeof oferta === 'object') {
    if (Number.isFinite(oferta.precioDiario) && oferta.precioDiario > 0) {
      // Si el producto ya tenía otra oferta, se conserva el menor precio.
      const anterior = precioConOferta(base, oferta.ofertaAnterior, exclusivo)
      return exclusivo ? anterior : Math.min(anterior, oferta.precioDiario)
    }
    const porcentaje = Number(oferta.porcentaje)
    return Number.isFinite(porcentaje) && porcentaje > 0 && porcentaje < 100
      ? Math.min(base, Math.max(1, Math.round(base * (1 - porcentaje / 100)))) : base
  }
  const precio = Number(oferta)
  return Number.isFinite(precio) && precio > 0 ? (exclusivo ? precio : Math.min(base, precio)) : base
}

export function aplicarOfertasAlMenu(menu, sliders, diaria = null) {
  const precios = preciosDeSliders(sliders, diaria)
  const lanzamiento = idsDePromosLanzamiento(sliders)
  const transformar = (p) => {
    const habitual = Number(p.unitPrice)
    const oferta = precioConOferta(habitual, precios.get(String(p.productId || p.id)), p.captaExclusivo === true)
    // Un precio de catálogo que bajó por debajo de la oferta nunca sube.
    if (!(oferta > 0 && (oferta < habitual || p.captaExclusivo === true)) || p.isDailyMenu) return p
    return { ...p, unitPrice: oferta, price: `$${oferta.toLocaleString('es-AR')}`, ofertaCapta: { precio: oferta, ...(p.captaExclusivo ? {} : { habitual }), ...(lanzamiento.has(String(p.productId || p.id)) ? { lanzamiento: true } : {}) } }
  }
  return {
    ...menu,
    categories: (menu.categories || []).map((c) => ({ ...c, items: (c.items || []).map(transformar) })),
    cartAddonItems: (menu.cartAddonItems || []).map(transformar),
    cartBeverageItems: (menu.cartBeverageItems || []).map(transformar),
  }
}

function precioDesactualizado() {
  const e = new Error('Cambió una oferta de Capta. Actualizá el menú y revisá el carrito antes de confirmar.')
  e.code = 'CAPTA_OFFER_CHANGED'
  e.statusCode = 409
  return e
}

/** Recalcula el importe de una oferta con opciones del catálogo, antes de guardar un pedido. */
export function validarLineasDeOferta(items, menu, sliders, diaria = null) {
  const precios = preciosDeSliders(sliders, diaria)
  const exentos = productosSinComisionDeSliders(sliders)
  const productos = [...(menu.categories || []).flatMap(c => c.items || []), ...(menu.cartAddonItems || []), ...(menu.cartBeverageItems || [])]
  const catalogo = new Map(productos.filter(p => !p.isDailyMenu).map(p => [String(p.productId || p.id), p]))
  return items.map((linea) => {
    const id = String(linea.productId || '')
    const producto = catalogo.get(id)
    if ((precios.has(id) || exentos.has(id)) && !producto) throw precioDesactualizado()
    const habitual = Number(producto?.unitPrice)
    const oferta = precioConOferta(habitual, precios.get(id), producto?.captaExclusivo === true)
    const vigente = oferta > 0 && (oferta < habitual || producto?.captaExclusivo === true)
    if (!vigente && linea.ofertaCapta) throw precioDesactualizado()
    if (!vigente && !exentos.has(id)) {
      return linea
    }
    if (!producto || producto.availableForOrder === false || !Number.isInteger(linea.quantity) || linea.quantity < 1 || linea.quantity > 999) throw precioDesactualizado()
    const grupos = (producto.optionGroups || []).filter((g) => !/included|incluye/i.test(`${g.display || ''} ${g.type || ''} ${g.title || ''}`))
    const selecciones = linea.seleccionesCapta && typeof linea.seleccionesCapta === 'object' ? linea.seleccionesCapta : {}
    let extras = 0
    for (const grupo of grupos) {
      const valor = selecciones[grupo.id]
      const elegidos = Array.isArray(valor) ? valor : valor ? [valor] : []
      const multiple = grupo.selection === 'multiple' || Number(grupo.selectionLimit) > 1
      const max = multiple ? Number(grupo.maxSelect || grupo.selectionLimit || 0) : 1
      const min = Math.max(Number(grupo.minSelect || 0), grupo.required ? 1 : 0)
      // Los selectores especiales de sabores, sin recargo, conservan su validación habitual.
      const conPrecio = grupo.options.some((o) => Number(o?.price || 0) !== 0)
      if (conPrecio && (elegidos.length < min || (max > 0 && elegidos.length > max))) throw precioDesactualizado()
      if (grupo.kind !== 'cantidades' && new Set(elegidos).size !== elegidos.length) throw precioDesactualizado()
      for (const elegido of elegidos) {
        const opcion = grupo.options.find((o) => String(typeof o === 'string' ? o : o.value ?? o.label) === String(elegido))
        if (!opcion) throw precioDesactualizado()
        extras += Number(opcion.price || 0)
      }
    }
    const unitPrice = Math.max(0, oferta + extras)
    if (!Number.isFinite(unitPrice) || Math.abs(Number(linea.unitPrice) - unitPrice) > 0.01) throw precioDesactualizado()
    return { ...linea, name: producto.name, unitPrice }
  })
}

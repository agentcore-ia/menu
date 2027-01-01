// "Tus favoritos": lo que el cliente marco con el corazon en este local, arriba del menu.
// Va en todas las plantillas, asi que las tarjetas traen sus propios colores (fila-favoritos.css).
import './fila-favoritos.css'

export default function FilaFavoritos({ items, onOpenDish, renderProductMedia }) {
  if (!items.length) return null
  return (
    <section className="fav-fila" aria-label="Tus favoritos">
      <h2>Tus favoritos</h2>
      <div className="fav-carrusel">
        {items.map((item) => (
          <button key={item.id} type="button" className="fav-tarjeta" onClick={() => onOpenDish(item)}>
            {item.hasCustomImage ? <span className="fav-foto">{renderProductMedia(item)}</span> : null}
            <span className="fav-textos">
              <span className="fav-nombre">{item.name}</span>
              <span className="fav-precio">{item.availableForOrder === false ? 'Sin stock' : item.price}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

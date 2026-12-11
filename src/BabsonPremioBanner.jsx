export default function BabsonPremioBanner({ premio, onVerPuntos }) {
  return (
    <button type="button" className="babson-premio-banner" onClick={onVerPuntos}>
      <span className="babson-premio-copy">
        <strong>Sumá {premio.pointsCost} Babson Coins</strong>
        <span>y ganate una cena para 2</span>
        <small>Ver mis puntos <span aria-hidden="true">→</span></small>
      </span>
      {premio.imageUrl ? <img src={premio.imageUrl} alt="" width="132" height="156" /> : null}
    </button>
  )
}

/** A abreviação que se vê e o nome inteiro para o leitor de tela. */
function ShortLabel({ text, name }: { text: string; name: string }) {
  return (
    <>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{name}</span>
    </>
  )
}

export { ShortLabel }

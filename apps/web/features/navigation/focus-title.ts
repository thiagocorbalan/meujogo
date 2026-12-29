/** For when what had the focus goes away with nothing next to it to take it. */
export function focusTitle(): void {
  // The scroll stays where the person was.
  document.querySelector("h1")?.focus({ preventScroll: true })
}

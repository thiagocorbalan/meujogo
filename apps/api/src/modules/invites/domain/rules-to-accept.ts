/** Cleared rules keep their row, with an empty text: there is nothing to accept. */
export function rulesToAccept<Rules extends { readonly contentMd: string }>(
  stored: Rules | null | undefined
): Rules | null {
  return stored?.contentMd ? stored : null
}

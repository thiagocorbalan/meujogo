type PolicySources = {
  nonce: string
  apiOrigin: string
  /** Of the `<style>` elements that the libraries add. */
  styleHashes: string
  hasWorker?: boolean
  isDev?: boolean
}

export function contentSecurityPolicy({ nonce, apiOrigin, styleHashes, hasWorker = false, isDev = false }: PolicySources): string {
  // Browsers that know `strict-dynamic` ignore 'self', which is for the ones that do not.
  const scripts = `'self' 'nonce-${nonce}' 'strict-dynamic'`
  return policyOf({
    "default-src": "'none'",
    // In development React uses `eval` to rebuild the stack of an error.
    "script-src": isDev ? `${scripts} 'unsafe-eval'` : scripts,
    // A hash would make the browser ignore 'unsafe-inline'.
    "style-src": isDev ? "'self' 'unsafe-inline'" : `'self' ${styleHashes}`,
    // `blob:` is an image that was chosen and not sent yet; the last one, the photo of a Google account.
    "img-src": `'self' blob: ${apiOrigin} https://lh3.googleusercontent.com`,
    "font-src": "'self'",
    "connect-src": `'self' ${apiOrigin}`,
    "worker-src": hasWorker ? "'self'" : "'none'",
    "object-src": "'none'",
    "base-uri": "'none'",
    // Every form is sent by script. One sent before the script loads would put what was typed in the address.
    "form-action": "'none'",
    "frame-ancestors": "'none'",
  })
}

type ShellSources = Pick<PolicySources, "apiOrigin" | "styleHashes"> & { scriptHashes: string }

/** For the page kept on the device: it is the same for everyone, so its scripts go by hash. */
export function shellSecurityPolicy({ scriptHashes, styleHashes, apiOrigin }: ShellSources): string {
  return policyOf({
    "default-src": "'none'",
    "script-src": `'self' ${scriptHashes}`,
    "style-src": `'self' ${styleHashes}`,
    "img-src": `'self' ${apiOrigin}`,
    "font-src": "'self'",
    "connect-src": apiOrigin,
    "base-uri": "'none'",
    "form-action": "'none'",
    "frame-ancestors": "'none'",
  })
}

function policyOf(directives: Record<string, string>): string {
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources}`)
    .join("; ")
}

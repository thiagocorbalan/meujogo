/** Anything else, such as `javascript:`, would run as the person who taps it. */
export function isWebLink(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

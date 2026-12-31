/**
 * For a dialog, held by the bottom so that a text that comes late does not push the buttons from under a finger.
 * `--half` is half of its height with everything in it, which puts it about in the middle of the screen.
 */
export const GROWS_UPWARDS =
  "top-auto bottom-(--hold) max-h-[calc(100dvh-var(--hold)-1rem)] translate-y-0 [--hold:max(1rem,calc(50dvh-var(--half)))]"

export const THEME_STORAGE_KEY = "theme"

/** What next-themes would choose, for where its provider is not on the page. */
export function isDarkThemeChosen(): boolean {
  const saved = savedTheme()
  return saved === "dark" || (saved !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches)
}

function savedTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY)
  } catch {
    return null
  }
}

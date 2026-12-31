import { screen } from "@testing-library/react"

/** The people that each section offers, by its title. */
export function offered(): Record<string, string[]> {
  const picker = screen.getByRole("group", { name: /^Quem/ })
  const lists = [...picker.querySelectorAll<HTMLElement>("[aria-labelledby]")]
  return Object.fromEntries(
    lists.map((list) => [
      document.getElementById(list.getAttribute("aria-labelledby") ?? "")?.textContent ?? "",
      [...list.querySelectorAll("button")].map(({ textContent }) => (textContent ?? "").slice(1)),
    ])
  )
}

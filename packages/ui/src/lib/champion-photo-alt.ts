const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

/** "Foto do campeão: Time Vermelho, 10/11" */
export function championPhotoAlt(teams: readonly { name: string }[], date: string): string {
  return `Foto do campeão: ${LIST.format(teams.map(({ name }) => name))}, ${date}`
}

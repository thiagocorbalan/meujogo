declare module "*.svg?raw" {
  const conteudo: string
  export default conteudo
}

declare module "*.webp?url" {
  const url: string
  export default url
}

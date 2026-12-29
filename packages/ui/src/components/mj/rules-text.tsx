import { memo } from "react"
import type { Root } from "mdast"
import Markdown, { type Components, type Options } from "react-markdown"
import { cn } from "@meujogo/ui/lib/utils"
import { parseRules, RULES_LINK_ATTRIBUTES, safeLink } from "@meujogo/ui/lib/rules-markdown"
import { rulesTextStyles } from "@meujogo/ui/lib/rules-styles"

type Processor = ThisParameterType<Extract<NonNullable<Options["remarkPlugins"]>[number], (...args: never[]) => unknown>>

type RulesTextProps = { markdown: string; className?: string }

/** Um nível abaixo do escrito, porque o `h1` é o título da tela. */
const COMPONENTS: Components = {
  h1: ({ children }) => <h2>{children}</h2>,
  h2: ({ children }) => <h3>{children}</h3>,
  h3: ({ children }) => <h4>{children}</h4>,
  h4: ({ children }) => <h5>{children}</h5>,
  h5: ({ children }) => <h6>{children}</h6>,
  a: ({ href, title, children }) =>
    href ? (
      <a href={href} title={title} {...RULES_LINK_ATTRIBUTES}>
        {children}
      </a>
    ) : (
      children
    ),
}

const ELEMENTS = ["h1", "h2", "h3", "h4", "h5", "h6", "p", "strong", "em", "ul", "ol", "li", "a", "blockquote", "br", "hr"]

/** As regras do grupo para leitura. HTML aparece como texto e imagem não carrega. */
const RulesText = memo(function RulesText({ markdown, className }: RulesTextProps) {
  const root = parseRules(markdown)
  return (
    <div data-slot="rules-text" className={cn(rulesTextStyles, className)}>
      {root ? (
        <Markdown
          remarkPlugins={[[withParsed, root]]}
          components={COMPONENTS}
          allowedElements={ELEMENTS}
          unwrapDisallowed
          urlTransform={(address) => safeLink(address)}
        />
      ) : (
        <p className="whitespace-pre-wrap">{markdown}</p>
      )}
    </div>
  )
})

/** The parser of `react-markdown` knows neither the dialect of the rules nor its limits. */
function withParsed(this: Processor, root: Root) {
  this.parser = () => root
}

export { RulesText }

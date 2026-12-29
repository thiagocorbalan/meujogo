"use client"

import * as React from "react"
import { Icon } from "@meujogo/ui/components/icon"
import { RulesVisualEditor } from "@meujogo/ui/components/mj/rules-visual-editor"
import { Alert, AlertDescription } from "@meujogo/ui/components/ui/alert"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@meujogo/ui/components/ui/tabs"
import { Textarea } from "@meujogo/ui/components/ui/textarea"
import { iconPath } from "@meujogo/ui/icons"
import { readRules } from "@meujogo/ui/lib/rules-document"
import { parseRules } from "@meujogo/ui/lib/rules-markdown"
import { cn } from "@meujogo/ui/lib/utils"

type RulesEditorProps = {
  /** O Markdown, que o modo visual só reescreve quando a pessoa muda algo nele. */
  value: string
  onChange: (markdown: string) => void
  /** Quem usa decide como contar; aqui só aparece. */
  count: number
  limit: number
  label?: string
  /** Id da mensagem de erro, que fica fora do editor. */
  errorId?: string
  readOnly?: boolean
}

/** Escreve as regras no modo visual ou direto em Markdown. */
function RulesEditor({ value, onChange, count, limit, label = "Regras", errorId, readOnly = false }: RulesEditorProps) {
  const counterId = React.useId()
  const isOverLimit = count > limit
  const field = {
    label,
    describedBy: errorId ? `${counterId} ${errorId}` : counterId,
    isInvalid: isOverLimit || errorId !== undefined,
    isReadOnly: readOnly,
  }

  return (
    <div data-slot="rules-editor" className="flex min-w-0 flex-col gap-3">
      <Tabs defaultValue="visual" className="gap-3">
        <TabsList aria-label="Modo de edição">
          <TabsTrigger value="visual">Visual</TabsTrigger>
          <TabsTrigger value="markdown">Markdown</TabsTrigger>
        </TabsList>
        <TabsContent value="visual">
          <VisualMode value={value} onChange={onChange} {...field} />
        </TabsContent>
        <TabsContent value="markdown">
          <PlainTextNotice markdown={value} />
          <div className="rounded-xl bg-surface p-2">
            <Textarea
              aria-label={field.label}
              aria-describedby={field.describedBy}
              aria-invalid={field.isInvalid || undefined}
              readOnly={readOnly}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              className="min-h-[50svh] p-4 leading-relaxed"
            />
          </div>
        </TabsContent>
      </Tabs>
      <p
        id={counterId}
        className={cn("text-right text-sm font-medium text-muted-foreground", isOverLimit && "font-semibold text-error-ink")}
      >
        <Count value={count} /> de <Count value={limit} />
      </p>
    </div>
  )
}

function Count({ value }: { value: number }) {
  return <span className="font-num text-base font-semibold">{value.toLocaleString("pt-BR")}</span>
}

function PlainTextNotice({ markdown }: { markdown: string }) {
  // Typing does not wait for the reading of a long text.
  const settled = React.useDeferredValue(markdown)
  const isPlain = React.useMemo(() => parseRules(settled) === null, [settled])
  return (
    <div role="status">
      {isPlain ? (
        <Notice className="mb-3">Este texto é complexo demais e vai aparecer sem formatação.</Notice>
      ) : null}
    </div>
  )
}

function Notice({ children, className }: { children: string; className?: string }) {
  return (
    <Alert role="note" className={className}>
      <Icon path={iconPath("info")} />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

type VisualModeProps = {
  value: string
  onChange: (markdown: string) => void
  label: string
  describedBy: string
  isInvalid: boolean
  isReadOnly: boolean
}

function VisualMode({ value, onChange, ...field }: VisualModeProps) {
  const [opened, setOpened] = React.useState(() => open(value, 0))
  // The text changed somewhere else, so the document on screen is an old one.
  if (value !== opened.written) setOpened(open(value, opened.version + 1))

  if (!opened.rules) {
    return (
      <Notice>Este texto é complexo demais para o modo visual. Edite no modo Markdown.</Notice>
    )
  }
  return (
    <RulesVisualEditor
      key={opened.version}
      rules={opened.rules}
      onWrite={(markdown) => {
        setOpened((current) => ({ ...current, written: markdown }))
        onChange(markdown)
      }}
      {...field}
    />
  )
}

function open(markdown: string, version: number) {
  return { rules: readRules(markdown), written: markdown, version }
}

export { RulesEditor }
export type { RulesEditorProps }

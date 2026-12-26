import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { REGEXP_ONLY_DIGITS } from "input-otp"
import { iconPath } from "@meujogo/ui/icons"
import { Icon } from "@meujogo/ui/components/icon"
import { BrandPattern } from "@meujogo/ui/components/mj/brand-pattern"
import { Field, FieldError, FieldLabel } from "@meujogo/ui/components/ui/field"
import { Input } from "@meujogo/ui/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@meujogo/ui/components/ui/input-otp"
import { Spinner } from "@meujogo/ui/components/ui/spinner"

/** Fundo de tela cheia do login: gradiente roxo escuro e o impulso a 6%. Escuro nos dois temas, daí a classe `dark`. */
function LoginBackground({ className, style, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="login-background"
      className={cn("dark relative isolate min-h-svh w-full overflow-hidden bg-[#1A0633] bg-login text-white", className)}
      style={style}
      {...props}
    >
      <BrandPattern pattern="impulse" opacity={0.06} position="-top-10 -right-10 size-[360px]" />
      <div className="relative">{children}</div>
    </div>
  )
}

type InviteCardProps = Omit<React.ComponentProps<"section">, "children"> & {
  /** Escudo do grupo; sem ele, as iniciais. */
  crest?: React.ReactNode
  initials?: string
  group: string
  detail?: React.ReactNode
  lead?: React.ReactNode
}

/** Convite para o grupo, em branco 8% sobre o fundo do login. */
function InviteCard({ crest, initials, group, detail, lead = "Você foi convidado para o", className, ...props }: InviteCardProps) {
  return (
    <section
      data-slot="invite-card"
      className={cn("flex items-center gap-3.5 rounded-xl bg-white/[0.08] p-4", className)}
      {...props}
    >
      {crest ?? (
        <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/[0.16] font-display text-[13px] font-semibold text-white">
          {initials}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="text-sm leading-snug font-medium text-white/80">{lead}</span>
        <span className="text-[15px] leading-snug font-bold text-white">{group}</span>
        {detail ? <span className="mt-0.5 text-[13px] leading-snug text-white/60">{detail}</span> : null}
      </span>
    </section>
  )
}

const LOGIN_BUTTON_VARIANTS = {
  solid: "bg-white text-purple hover:bg-[#F4F1F7]",
  outline: "border-[1.5px] border-white/70 text-white hover:bg-white/[0.08]",
} as const

type LoginButtonProps = Omit<React.ComponentProps<"button">, "ref"> & {
  variant?: keyof typeof LOGIN_BUTTON_VARIANTS
  /** Path MDI (ver `iconPath()` em `@meujogo/ui/icons`). */
  icon?: string
  loading?: boolean
}

/** Pílula de 52 px do login: `solid` para a ação principal, `outline` para a secundária. */
function LoginButton({ variant = "solid", icon, loading = false, disabled, className, children, ...props }: LoginButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="login-button"
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      aria-busy={loading || undefined}
      className={cn(
        "relative flex h-input w-full items-center justify-center gap-3 rounded-full px-4 text-base font-bold transition-[background-color,transform] duration-150 ease-out outline-none select-none focus-visible:ring-3 focus-visible:ring-ring active:not-aria-disabled:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-disabled:cursor-default",
        LOGIN_BUTTON_VARIANTS[variant],
        className
      )}
      {...props}
    >
      {loading ? (
        <>
          <Spinner aria-hidden="true" className="size-5" />
          <span className="sr-only">{children}</span>
        </>
      ) : (
        <>
          {icon ? <Icon path={icon} className="size-5" /> : null}
          {children}
        </>
      )}
    </ButtonPrimitive>
  )
}

/** Mensagem de erro sobre o fundo do login. */
function LoginError({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <FieldError data-slot="login-error" className={cn("flex items-start gap-1.5 leading-snug", className)} {...props}>
      <Icon path={iconPath("error")} className="mt-px size-[18px]" />
      <span>{children}</span>
    </FieldError>
  )
}

type LoginFieldProps = Omit<React.ComponentProps<"input">, "id"> & {
  label: string
  /** Path MDI à esquerda; o envelope por padrão. */
  icon?: string
  error?: React.ReactNode
}

/** Campo translúcido do login, com o rótulo acima e o erro abaixo. */
function LoginField({ label, icon = iconPath("email-outline"), error, className, ...props }: LoginFieldProps) {
  const id = React.useId()
  const errorId = `${id}-error`
  return (
    <Field>
      <FieldLabel htmlFor={id} className="text-[13px] text-white/80">
        {label}
      </FieldLabel>
      <div className="relative">
        <Icon path={icon} className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-white/60" />
        <Input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            "rounded-full border border-white/[0.12] bg-white/[0.08] pr-5 pl-12 text-white placeholder:text-white/50",
            className
          )}
          {...props}
        />
      </div>
      {error ? <LoginError id={errorId}>{error}</LoginError> : null}
    </Field>
  )
}

const CODE_LENGTH = 6

type LoginCodeInputProps = {
  value: string
  onChange: (value: string) => void
  onComplete?: (code: string) => void
  error?: React.ReactNode
  disabled?: boolean
  autoFocus?: boolean
  ref?: React.Ref<HTMLInputElement>
}

/** Seis caixas do código de acesso sobre o fundo do login; encolhem em telas estreitas. */
function LoginCodeInput({ value, onChange, onComplete, error, disabled, autoFocus, ref }: LoginCodeInputProps) {
  const errorId = React.useId()
  return (
    <div data-slot="login-code-input" className="flex w-full flex-col items-center gap-3">
      <InputOTP
        ref={ref}
        value={value}
        onChange={onChange}
        onComplete={onComplete}
        maxLength={CODE_LENGTH}
        pattern={REGEXP_ONLY_DIGITS}
        inputMode="numeric"
        autoComplete="one-time-code"
        pasteTransformer={(pasted) => pasted.replace(/[\s-]/g, "")}
        // The default strategy widens the field past the screen edge on narrow phones.
        pushPasswordManagerStrategy="none"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={`Código de ${CODE_LENGTH} dígitos`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        containerClassName="w-full"
      >
        <InputOTPGroup aria-hidden="true" className="w-full justify-center">
          {Array.from({ length: CODE_LENGTH }, (_, index) => (
            <InputOTPSlot
              key={index}
              index={index}
              aria-invalid={error ? true : undefined}
              className="w-auto max-w-12 min-w-0 flex-1 bg-white/[0.08] text-white"
            />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {error ? <LoginError id={errorId}>{error}</LoginError> : null}
    </div>
  )
}

export { LoginBackground, InviteCard, LoginButton, LoginField, LoginCodeInput, LoginError }
export type { InviteCardProps, LoginButtonProps, LoginFieldProps, LoginCodeInputProps }

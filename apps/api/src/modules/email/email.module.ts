import { Global, Logger, Module, type Provider } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { Resend } from "resend"
import type { Env } from "../../config/env.js"
import { EMAIL_SENDER, type EmailSender } from "../../kernel/email-sender.js"
import { LogEmailSender } from "./infrastructure/log-email-sender.js"
import { ResendEmailSender } from "./infrastructure/resend-email-sender.js"
import {
  createLocalSmtpTransport,
  SmtpEmailSender,
} from "./infrastructure/smtp-email-sender.js"

type EmailEnv = Pick<
  Env,
  "NODE_ENV" | "RESEND_API_KEY" | "EMAIL_FROM" | "SMTP_HOST" | "SMTP_PORT"
>

const LOCAL_EMAIL_FROM = "Meu Jogo <nao-responda@meujogo.localhost>"

export function createEmailSender(env: EmailEnv): EmailSender {
  if (env.RESEND_API_KEY && env.EMAIL_FROM) {
    return new ResendEmailSender(
      new Resend(env.RESEND_API_KEY).emails,
      env.EMAIL_FROM
    )
  }
  if (env.NODE_ENV !== "development") {
    throw new Error(
      "RESEND_API_KEY and EMAIL_FROM are required outside development"
    )
  }
  if (env.SMTP_HOST && env.SMTP_PORT) {
    return new SmtpEmailSender(
      createLocalSmtpTransport(env.SMTP_HOST, env.SMTP_PORT),
      env.EMAIL_FROM ?? LOCAL_EMAIL_FROM
    )
  }
  return new LogEmailSender(new Logger("Email"))
}

const providers: Provider[] = [
  {
    provide: EMAIL_SENDER,
    inject: [ConfigService],
    useFactory: (config: ConfigService<Env, true>) =>
      createEmailSender({
        NODE_ENV: config.get("NODE_ENV", { infer: true }),
        RESEND_API_KEY: config.get("RESEND_API_KEY", { infer: true }),
        EMAIL_FROM: config.get("EMAIL_FROM", { infer: true }),
        SMTP_HOST: config.get("SMTP_HOST", { infer: true }),
        SMTP_PORT: config.get("SMTP_PORT", { infer: true }),
      }),
  },
]

@Global()
@Module({ providers, exports: [EMAIL_SENDER] })
export class EmailModule {}

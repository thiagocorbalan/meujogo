import * as React from "react"
import { cn } from "@meujogo/ui/lib/utils"
import { Icon } from "@meujogo/ui/components/icon"
import { iconPath } from "@meujogo/ui/icons"
import { EmptyPhotoFrame, PhotoFrame, UnopenedPhoto } from "@meujogo/ui/components/mj/photo-frame"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { HeaderButton, ProfileButton, ImmersiveBlock, ImmersiveSheet, DetailHeader, ImmersiveHeader, RootHeader } from "@meujogo/ui/components/mj/header"
import { Hero, HeroAction, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"
import { BrandPattern } from "@meujogo/ui/components/mj/brand-pattern"
import { LiveDot, LiveBadge } from "@meujogo/ui/components/mj/live-badge"
import { Vest, VEST_NAMES, VestDisc, type VestColor } from "@meujogo/ui/components/mj/vest"
import { Scoreboard, type Scorer } from "@meujogo/ui/components/mj/scoreboard"
import { SimulationBanner } from "@meujogo/ui/components/mj/simulation-banner"
import { MatchTimer } from "@meujogo/ui/components/mj/match-timer"
import { BottomNav } from "@meujogo/ui/components/mj/bottom-nav"
import { GroupSwitcher } from "@meujogo/ui/components/mj/group-switcher"
import { Button } from "@meujogo/ui/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@meujogo/ui/components/ui/sheet"
import { toastFailure, toastNotice } from "@meujogo/ui/components/ui/sonner"
import { StatusChip, ListRow, ListGroup, SectionTitle } from "@meujogo/ui/components/mj/list"
import { OperatorActions, PlayerRow, TeamPanel } from "@meujogo/ui/components/mj/operator"
import { AssistPicker } from "@meujogo/ui/components/mj/assist-picker"
import { MatchRow } from "@meujogo/ui/components/mj/match-row"
import { MatchupCard } from "@meujogo/ui/components/mj/matchup-card"
import { PlayerCheckRow } from "@meujogo/ui/components/mj/player-check-row"
import { PlayerStandingsTable, type PlayerStanding } from "@meujogo/ui/components/mj/player-standings-table"
import { StandingsTable, type StandingsTeam } from "@meujogo/ui/components/mj/standings-table"
import { TimelineRow } from "@meujogo/ui/components/mj/timeline-row"
import { Stat, StatGroup } from "@meujogo/ui/components/mj/stat"
import { BarChart, LineChart } from "@meujogo/ui/components/mj/chart"
import { InviteCard, LoginBackground, LoginButton, LoginCodeInput, LoginField } from "@meujogo/ui/components/mj/login"
import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { ActionBar } from "@meujogo/ui/components/mj/action-bar"
import { AddressField } from "@meujogo/ui/components/mj/address-field"
import { AttributeRating, type AttributeRatingProps, type AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { ChampionCard } from "@meujogo/ui/components/mj/champion-card"
import { ChampionHero } from "@meujogo/ui/components/mj/champion-hero"
import { ChoiceField } from "@meujogo/ui/components/mj/choice-field"
import { ColorPicker } from "@meujogo/ui/components/mj/color-picker"
import { ConnectionStatus } from "@meujogo/ui/components/mj/connection-status"
import { DetailList, DetailRow } from "@meujogo/ui/components/mj/detail-list"
import { Disclosure } from "@meujogo/ui/components/mj/disclosure"
import { DrawBalance, type DrawBalanceProps } from "@meujogo/ui/components/mj/draw-balance"
import { EloChangeRow } from "@meujogo/ui/components/mj/elo-change-row"
import { EmblemUpload } from "@meujogo/ui/components/mj/emblem-upload"
import { DateTimeField, type DateTimeFieldProps, type DateTimeValue } from "@meujogo/ui/components/mj/date-time-field"
import { TextField } from "@meujogo/ui/components/mj/text-field"
import { GroupCrest } from "@meujogo/ui/components/mj/group-crest"
import { IdentityPreview } from "@meujogo/ui/components/mj/identity-preview"
import { FilterPills } from "@meujogo/ui/components/mj/filter-pills"
import { InviteLinkCard } from "@meujogo/ui/components/mj/invite-link-card"
import { JoinRequestRow } from "@meujogo/ui/components/mj/join-request-row"
import { SwitchField } from "@meujogo/ui/components/mj/switch-field"
import { ImageUpload } from "@meujogo/ui/components/mj/image-upload"
import { NumberStepper } from "@meujogo/ui/components/mj/number-stepper"
import { OptionCard, OptionCardGroup } from "@meujogo/ui/components/mj/option-card"
import { PlayerPicker, type PickerSection } from "@meujogo/ui/components/mj/player-picker"
import { RankingRow } from "@meujogo/ui/components/mj/ranking-row"
import { PlayerRatingRow } from "@meujogo/ui/components/mj/player-rating-row"
import { VestPicker } from "@meujogo/ui/components/mj/vest-picker"
import { VestSetEditor, type VestItem, type VestSetErrors } from "@meujogo/ui/components/mj/vest-set-editor"
import { Section, Block, Demo, Code } from "./_shared"

/* ------------------------------------------------------------------ */
/* Dados de exemplo                                                    */
/* ------------------------------------------------------------------ */

const ELO_LABELS = ["01/09", "08/09", "15/09", "22/09", "29/09", "06/10", "13/10", "20/10", "27/10", "03/11"]
const ELO_VALUES = [1198, 1211, 1204, 1226, 1240, 1233, 1251, 1262, 1273, 1287]

type Player = { id: string; name: string; initials: string; tone: "purple" | "light"; goalkeeper?: boolean }

const LINEUP: Record<"red" | "yellow", Player[]> = {
  red: [
    { id: "ma", name: "Marcão", initials: "MA", tone: "purple", goalkeeper: true },
    { id: "gu", name: "Guga", initials: "GU", tone: "purple" },
    { id: "te", name: "Teteu", initials: "TE", tone: "light" },
    { id: "sa", name: "Sandro", initials: "SA", tone: "purple" },
    { id: "pe", name: "Pedrão", initials: "PE", tone: "light" },
  ],
  yellow: [
    { id: "ju", name: "Juninho", initials: "JU", tone: "purple", goalkeeper: true },
    { id: "ra", name: "Rafa", initials: "RA", tone: "purple" },
    { id: "du", name: "Dudu", initials: "DU", tone: "light" },
    { id: "ca", name: "Caio", initials: "CA", tone: "purple" },
    { id: "vi", name: "Vitão", initials: "VI", tone: "light" },
  ],
}

const GUGA: Scorer = { id: "gu", name: "Guga", goals: [{ minute: "2'" }] }
const RAFA: Scorer = { id: "ra", name: "Rafa", goals: [{ minute: "5'", mark: "pen" }] }
const DUDU: Scorer = { id: "du", name: "Dudu", goals: [{ minute: "7'" }] }

/** Mais autores do que cabem, com nome longo, muitos gols e um sem minuto. */
const CROWDED_SCORERS: Scorer[] = [
  { id: "gu", name: "Guga", goals: [{ minute: "2'" }, {}] },
  { id: "ma", name: "Maximiliano Albuquerque", goals: [{ minute: "3'" }] },
  { id: "te", name: "Teteu", goals: [{ minute: "4'" }, { minute: "5'", mark: "pen" }, { minute: "7'" }, { minute: "8'" }, { minute: "9'" }] },
  { id: "sa", name: "Sandro", goals: [{ minute: "6'" }] },
  { id: "pe", name: "Pedrão", goals: [{ minute: "9'" }] },
]

const INITIAL_GOALS: Record<string, number> = { gu: 1, ra: 1, du: 1 }

const SEASON_PLAYERS: PlayerStanding[] = [
  { id: "gu", name: "Guga", initials: "GU", position: 1, crown: "leader", points: 214, played: 118, wins: 64, draws: 22, losses: 32, pointsRate: 214 / 354, goals: 71 },
  { id: "ra", name: "Rafa", initials: "RA", position: 2, self: true, points: 187, played: 104, wins: 55, draws: 22, losses: 27, pointsRate: 187 / 312, goals: 38 },
  { id: "ma", name: "Maximiliano Albuquerque dos Santos", initials: "MS", position: 3, points: 43, played: 27, wins: 13, draws: 4, losses: 10, pointsRate: 43 / 81, goals: 9 },
  { id: "te", name: "Teteu", initials: "TE", position: 3, points: 43, played: 27, wins: 13, draws: 4, losses: 10, pointsRate: 43 / 81, goals: 9 },
  { id: "du", name: "Dudu", initials: "DU", position: 5, points: 1, played: 3, wins: 0, draws: 1, losses: 2, pointsRate: 1 / 9, goals: 0 },
]

const STANDINGS: StandingsTeam[] = [
  { id: "red", color: "red", name: "Vermelho", position: 1, leader: true, points: 4, played: 2, wins: 1, draws: 1, losses: 0, goalDifference: 1 },
  { id: "black", color: "black", name: "Preto", position: 2, leader: false, points: 3, played: 2, wins: 1, draws: 0, losses: 1, goalDifference: 0 },
  { id: "yellow", color: "yellow", name: "Amarelo", position: 3, leader: false, points: 1, played: 2, wins: 0, draws: 1, losses: 1, goalDifference: -1 },
]

/** Dois times empatados em tudo dividem o título. */
const CO_CHAMPIONS: StandingsTeam[] = [
  { id: "wine", hex: "#5B1A2E", name: "Vinho", position: 1, leader: true, points: 12, played: 6, wins: 4, draws: 0, losses: 2, goalDifference: 11 },
  { id: "white", hex: "#FFFFFF", name: "Branco", position: 1, leader: true, points: 12, played: 6, wins: 4, draws: 0, losses: 2, goalDifference: 11 },
  { id: "teal", hex: "#0FA3A3", name: "Verde-água florescente", position: 3, leader: false, points: 0, played: 6, wins: 0, draws: 0, losses: 6, goalDifference: -22 },
]

const VEST_COLORS: VestColor[] = ["yellow", "red", "black", "blue", "white"]

/* ------------------------------------------------------------------ */
/* Peças da vitrine                                                    */
/* ------------------------------------------------------------------ */

function Phone({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative mx-auto w-full max-w-[390px] overflow-hidden rounded-[28px] border border-border bg-background max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:max-w-none max-sm:rounded-none max-sm:border-x-0", className)}>
      {children}
    </div>
  )
}

const LIVE_TABS = [
  { value: "score", label: "Marcar" },
  { value: "timeline", label: "Linha do tempo" },
  { value: "standings", label: "Tabela" },
]

function Snackbar({ children, action }: { children: React.ReactNode; action: string }) {
  return (
    <div role="status" className="flex h-12 items-center gap-2 rounded-lg bg-snackbar pr-2 pl-4 text-white dark:bg-surface-2">
      <Icon path={iconPath("goal")} className="size-[18px]" />
      <span className="text-sm leading-tight font-semibold">{children}</span>
      <button type="button" className="ml-auto h-9 rounded-full px-3 text-sm font-bold text-lavender outline-none focus-visible:ring-3 focus-visible:ring-ring">
        {action}
      </button>
    </div>
  )
}

function Num({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("font-num font-semibold", className)}>{children}</span>
}

function useCountdown(start: number) {
  const [remaining, setRemaining] = React.useState(start)
  const [paused, setPaused] = React.useState(false)
  React.useEffect(() => {
    if (paused) return
    const id = window.setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(id)
  }, [paused])
  return { remaining, paused, toggle: () => setPaused((p) => !p) }
}

function LiveMatchTimer({ start = 438, initiallyPaused = false, className }: { start?: number; initiallyPaused?: boolean; className?: string }) {
  const r = useCountdown(start)
  const [held, setHeld] = React.useState(initiallyPaused)
  const paused = held || r.paused
  return (
    <MatchTimer
      className={className}
      remaining={r.remaining}
      duration={600}
      paused={paused}
      onToggle={() => (held ? setHeld(false) : r.toggle())}
    />
  )
}

/* ------------------------------------------------------------------ */
/* Composições                                                         */
/* ------------------------------------------------------------------ */

const MY_GROUPS = [
  { id: "racha-do-bolinha", name: "Racha do Bolinha", role: "Dono", color: "#2F6FD6", initialsColor: "#FFFFFF" },
  { id: "pelada-de-quinta", name: "Pelada de quinta", role: "Jogador" },
  { id: "society-da-firma", name: "Society da firma e dos amigos do Tadeu", role: "Moderador" },
]

function GroupSwitcherSheet() {
  const [current, setCurrent] = React.useState("racha-do-bolinha")
  const [open, setOpen] = React.useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="secondary" />}>Abrir a troca de grupo</SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Seus grupos</SheetTitle>
        </SheetHeader>
        <GroupSwitcher
          className="mb-4"
          groups={MY_GROUPS}
          current={current}
          onSelect={(id) => {
            setCurrent(id)
            setOpen(false)
          }}
        />
      </SheetContent>
    </Sheet>
  )
}

function PerformanceCard() {
  return (
    <div className="flex flex-col gap-3">
      <SectionTitle title="Seu desempenho" action={<a href="#screen-patterns">Ver tudo</a>} />
      <div className="flex flex-col gap-4 rounded-xl bg-surface p-4">
        <div>
          <span className="block text-xs font-semibold text-muted-foreground">ELO</span>
          <div className="mt-0.5 flex items-center gap-3">
            <span className="font-num text-5xl leading-none font-bold text-ink">1287</span>
            <StatusChip className="h-6">
              <span aria-hidden="true" className="size-2 rounded-full bg-tier-gold" />
              Ouro
            </StatusChip>
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-ink">
            <Icon path={iconPath("up")} className="size-4" />
            <span className="font-num text-base font-bold">+14</span> na última sessão
          </p>
        </div>
        <div>
          <div className="mb-2 flex items-baseline justify-between text-xs text-muted-foreground">
            <span className="font-semibold">Evolução do ELO</span>
            <span className="font-medium">
              últimas <Num className="font-bold">10</Num> sessões
            </span>
          </div>
          <LineChart
            labels={ELO_LABELS}
            values={ELO_VALUES}
            min={1180}
            max={1300}
            step={40}
            references={[{ value: 1250, label: "Ouro" }]}
            accessibleLabel="Evolução do ELO nas últimas 10 sessões, de 1198 a 1287"
          />
        </div>
        <StatGroup className="border-t border-chart-grid pt-4">
          <Stat value="31" label="pts" />
          <Stat value="57%" label="aproveit." />
          <Stat value="12" label="gols" />
          <Stat value="7" label="assist." />
        </StatGroup>
        <div>
          <div className="mb-1 flex items-baseline justify-between text-xs text-muted-foreground">
            <span className="font-semibold">Temporada 2026</span>
            <span className="font-medium">
              <Num className="font-bold">18</Num> jogos
            </span>
          </div>
          <BarChart
            labels={["Temporada"]}
            series={[
              { label: "Vitórias", abbreviation: "V", values: [9] },
              { label: "Empates", abbreviation: "E", values: [4] },
              { label: "Derrotas", abbreviation: "D", values: [5] },
            ]}
            horizontal
            stacked
            axes={false}
            max={18}
            height={56}
            accessibleLabel="Temporada 2026: 9 vitórias, 4 empates e 5 derrotas em 18 jogos"
          />
        </div>
      </div>
    </div>
  )
}

function DashboardTop() {
  return (
    <Phone>
      <RootHeader
        group="Racha do Bolinha"
        notifications={3}
        onNotifications={() => {}}
        avatar={<PlayerAvatar initials="RF" size={32} />}
        onProfile={() => {}}
        title="Fala, Rodrigo"
        meta="Temporada 2026"
      />
      <div className="flex flex-col gap-6 px-4 pt-6 pb-6">
        <Hero action={<HeroAction>Confirmar presença</HeroAction>}>
          <div className="flex flex-col">
            <span className="font-num text-xl leading-tight font-semibold">Terça, 10/11 · 20h</span>
            <span className="mt-0.5 text-sm font-medium text-white/70">Arena Vila Madalena</span>
          </div>
          <div>
            <HeroNumber value="14/19" label="confirmados" />
            <p className="mt-1 text-sm text-white/80">Você ainda não respondeu</p>
          </div>
        </Hero>
        <PerformanceCard />
      </div>
      <BottomNav active="home" />
    </Phone>
  )
}

function LiveMatch() {
  const [goals, setGoals] = React.useState<Record<string, number>>(INITIAL_GOALS)
  const [history, setHistory] = React.useState<string[]>(["du"])
  const [tab, setTab] = React.useState("score")
  const score = (id: string) => {
    setGoals((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 }))
    setHistory((u) => [...u, id])
  }
  const undo = () => {
    const id = history[history.length - 1]
    if (!id) return
    setGoals((g) => ({ ...g, [id]: Math.max(0, (g[id] ?? 0) - 1) }))
    setHistory((u) => u.slice(0, -1))
  }
  const teamGoals = (side: "red" | "yellow") => LINEUP[side].reduce((s, j) => s + (goals[j.id] ?? 0), 0)
  const lastScorer = [...LINEUP.red, ...LINEUP.yellow].find((j) => j.id === history[history.length - 1])?.name

  return (
    <Phone className="bg-surface">
      <ImmersiveBlock>
        <ImmersiveHeader
          title="Partida 4 de 6"
          subtitle="Racha do Bolinha · terça"
          onBack={() => {}}
          action={<HeaderButton tone="immersive" icon={iconPath("more-vertical")} label="Mais opções" />}
        />
        <div className="my-3 flex justify-center">
          <LiveBadge />
        </div>
        <Scoreboard
          home={{ color: "red", name: "Time Vermelho", goals: teamGoals("red"), scorers: [GUGA] }}
          away={{ color: "yellow", name: "Time Amarelo", goals: teamGoals("yellow"), scorers: [RAFA, DUDU] }}
          onShowScorers={() => setTab("timeline")}
        />
        <LiveMatchTimer className="mt-4" />
      </ImmersiveBlock>
      <ImmersiveSheet>
        <FilterPills label="Visão da partida" options={LIVE_TABS} value={tab} onChange={setTab} />
        <p className="text-[13px] leading-tight font-medium text-muted-foreground">Toque no jogador para marcar o gol</p>
        <div className="grid grid-cols-2 gap-3">
          {(["red", "yellow"] as const).map((side) => (
            <TeamPanel key={side} color={side} name={side === "red" ? "Vermelho" : "Amarelo"} goals={teamGoals(side)}>
              {LINEUP[side].map((j) => (
                <PlayerRow
                  key={j.id}
                  name={j.name}
                  initials={j.initials}
                  tone={j.tone}
                  goalkeeper={j.goalkeeper}
                  goals={goals[j.id]}
                  onScore={() => score(j.id)}
                />
              ))}
            </TeamPanel>
          ))}
        </div>
        <OperatorActions onUndo={undo} undoDisabled={!history.length} />
        {lastScorer ? <Snackbar action="Desfazer">Gol de {lastScorer} registrado</Snackbar> : null}
      </ImmersiveSheet>
    </Phone>
  )
}

function AssistStep() {
  const [isOpen, setIsOpen] = React.useState(false)
  const close = () => setIsOpen(false)
  React.useEffect(() => {
    if (!isOpen) return
    const id = window.setTimeout(close, 5000)
    return () => window.clearTimeout(id)
  }, [isOpen])
  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger render={<Button variant="secondary" className="self-start" />}>Marcar gol de Sandro</SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0">
        <SheetHeader className="pr-14">
          <SheetTitle>Assistência de?</SheetTitle>
          <SheetDescription>Gol de Sandro</SheetDescription>
        </SheetHeader>
        <div className="overflow-y-auto px-4 pt-1 pb-6">
          <AssistPicker
            team={{ title: "Time Vermelho", vestHex: "#D93636", players: LINEUP.red.filter(({ id }) => id !== "sa") }}
            onChoose={close}
            onSkip={close}
            durationMs={5000}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}

function Login() {
  return (
    <Phone className="border-0">
      <LoginBackground className="min-h-0">
        <div className="flex flex-col px-4 pt-14 pb-10">
          <div className="flex justify-center">
            <BrandMark variant="primary" className="h-40" />
          </div>
          <div className="mt-10 text-center">
            <h1 className="font-display text-[28px] leading-tight font-semibold text-white">Entre para jogar</h1>
            <p className="mx-auto mt-2 max-w-[300px] text-[15px] leading-relaxed text-white/70">
              Use sua conta Google ou receba um código no e-mail.
            </p>
          </div>
          <InviteCard className="mt-7" crest={<GroupCrest {...CREST} />} group="Racha do Bolinha" detail="Arena Vila Madalena · terça 20h" />
          <div className="mt-7 flex flex-col gap-5">
            <LoginButton icon={iconPath("google")}>Entrar com Google</LoginButton>
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-white/15" />
              <span className="text-sm text-white/55">ou</span>
              <span className="h-px flex-1 bg-white/15" />
            </div>
            <LoginField label="E-mail" type="email" placeholder="voce@email.com" />
            <LoginButton variant="outline">Receber código</LoginButton>
          </div>
          <p className="mt-8 text-center text-[13px] leading-relaxed text-white/55">
            Ao entrar você aceita os Termos e a Privacidade
          </p>
        </div>
      </LoginBackground>
    </Phone>
  )
}

function LoginCode() {
  const [code, setCode] = React.useState("")
  return (
    <Phone className="border-0">
      <LoginBackground className="min-h-0">
        <div className="flex flex-col px-4 pt-3 pb-10">
          <HeaderButton tone="immersive" icon={iconPath("back")} label="Voltar" />
          <div className="mt-10 text-center">
            <h1 className="font-display text-[28px] leading-tight font-semibold text-white">Confere seu e-mail</h1>
            <p className="mx-auto mt-2 max-w-[300px] text-[15px] leading-relaxed text-white/70">
              Mandamos um código de 6 dígitos para rodrigo@email.com.
            </p>
          </div>
          <div className="mt-7">
            <LoginCodeInput value={code} onChange={setCode} />
          </div>
        </div>
      </LoginBackground>
    </Phone>
  )
}

function LoginStates() {
  const [code, setCode] = React.useState("482")
  return (
    <LoginBackground className="min-h-0 rounded-[28px]">
      <div className="flex flex-col gap-5 px-4 py-7">
        <InviteCard crest={<GroupCrest name={LONG_NAME} />} group={LONG_NAME} />
        <LoginButton loading>Entrar com Google</LoginButton>
        <LoginButton variant="outline" loading>
          Receber código
        </LoginButton>
        <LoginButton disabled>Entrar com Google</LoginButton>
        <LoginField label="E-mail" type="email" defaultValue="rodrigo@email" error="Esse e-mail não parece certo. Confere?" />
        <LoginCodeInput value={code} onChange={setCode} error="Código errado. Confere e digita de novo." />
      </div>
    </LoginBackground>
  )
}

const PLAYER_FILTERS = [
  { value: "active", label: "Ativos", count: 19 },
  { value: "injured", label: "Lesionados", count: 1 },
  { value: "inactive", label: "Inativos", count: 3 },
]

function PlayerFilters() {
  const [filter, setFilter] = React.useState("active")
  return <FilterPills label="Filtrar jogadores" options={PLAYER_FILTERS} value={filter} onChange={setFilter} />
}

const POSITIONS = [
  { value: "outfield", label: "Linha" },
  { value: "goalkeeper", label: "Goleiro" },
]

function PositionChoice() {
  const [position, setPosition] = React.useState("outfield")
  return <ChoiceField label="Posição" options={POSITIONS} value={position} onChange={setPosition} />
}

const REASONS = [
  { value: "injury", label: "Lesão" },
  { value: "fatigue", label: "Cansaço" },
  { value: "rotation", label: "Rodízio" },
  { value: "none", label: "Sem motivo" },
]

function ReasonChoice() {
  const [reason, setReason] = React.useState("fatigue")
  return <ChoiceField label="Motivo" options={REASONS} columns={2} value={reason} onChange={setReason} />
}

const CHANGE_TYPES = [
  { value: "temporary", label: "Temporária", description: "Só nesta partida; na próxima o time volta ao que era." },
  { value: "permanent", label: "Permanente", description: "Muda o time." },
]

function TypeChoice() {
  const [type, setType] = React.useState("temporary")
  const description = CHANGE_TYPES.find(({ value }) => value === type)?.description
  return <ChoiceField label="Tipo" options={CHANGE_TYPES} value={type} description={description} onChange={setType} />
}

type RatingExampleProps = Pick<AttributeRatingProps, "whenChosenAgain"> & { initialValue: Partial<AttributeValues> }

function Rating({ initialValue, whenChosenAgain }: RatingExampleProps) {
  const [value, setValue] = React.useState(initialValue)
  return <AttributeRating label="Atributos de jogo" value={value} onChange={setValue} whenChosenAgain={whenChosenAgain} />
}

const MEDIUM_IN_ALL: AttributeValues = { skill: "medium", fieldPosition: "midfield", pace: "medium" }

const PLAYERS_TO_RATE = [
  { id: "du", name: "Dudu", initials: "DU", isRated: false, value: MEDIUM_IN_ALL },
  { id: "we", name: "Wellington da Silva Sauro Júnior", initials: "WJ", isRated: false, value: MEDIUM_IN_ALL },
  { id: "ca", name: "Caio", initials: "CA", isRated: true, value: { skill: "high", fieldPosition: "attack", pace: "fast" } },
] as const

function PlayersToRate({ disabled }: { disabled?: boolean }) {
  const [touched, setTouched] = React.useState<Record<string, AttributeValues>>({})
  const rate = React.useCallback(
    (id: string, value: AttributeValues) => setTouched((current) => ({ ...current, [id]: value })),
    []
  )
  return (
    <ListGroup>
      {PLAYERS_TO_RATE.map(({ isRated, value, ...player }) => (
        <PlayerRatingRow
          key={player.id}
          {...player}
          value={touched[player.id] ?? value}
          status={touched[player.id] ? "to-save" : isRated ? "rated" : "unrated"}
          onRate={rate}
          disabled={disabled}
        />
      ))}
    </ListGroup>
  )
}

function Upload(props: Pick<React.ComponentProps<typeof ImageUpload>, "label" | "initials" | "error" | "disabled">) {
  const [file, setFile] = React.useState<File | null>(null)
  return <ImageUpload {...props} file={file} onFileChange={setFile} />
}

/** Um desenho no lugar de uma foto de verdade. */
function samplePhoto(width: number, height: number) {
  const people = [0.2, 0.35, 0.5, 0.65, 0.8]
    .map((x) => `<circle cx="${x * width}" cy="${height * 0.45}" r="${width * 0.05}" fill="#F2D3B3"/><rect x="${(x - 0.06) * width}" y="${height * 0.45 + width * 0.05}" width="${width * 0.12}" height="${height * 0.25}" rx="12" fill="#D93636"/>`)
    .join("")
  const drawing = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#3E7B4F"/>${people}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(drawing)}`
}

function PhotoUpload(props: Pick<React.ComponentProps<typeof ImageUpload>, "error"> & { currentUrl: string | null }) {
  const [file, setFile] = React.useState<File | null>(null)
  return (
    <ImageUpload
      {...props}
      label="Foto"
      file={file}
      onFileChange={setFile}
      preview={<PhotoFrame source={file ?? props.currentUrl} alt="" fallback={<EmptyPhotoFrame />} />}
    />
  )
}

const HALL_RED = {
  id: "red",
  name: "Time Vermelho",
  hex: "#D93636",
  players: [
    { id: "gu", name: "Guga", initials: "GU" },
    { id: "ra", name: "Rafa", initials: "RA" },
    { id: "ma", name: "Marcão", initials: "MA" },
    { id: "ms", name: "Maximiliano Albuquerque dos Santos", initials: "MS" },
    { id: "jr", name: "Jogador removido", initials: "JR" },
  ],
}
const HALL_WHITE = {
  id: "white",
  name: "Time Branco",
  hex: "#FFFFFF",
  players: [
    { id: "du", name: "Dudu", initials: "DU" },
    { id: "te", name: "Teteu", initials: "TE" },
  ],
}

const DRAWN_TEAM = { averageElo: 1238, goalsPerMatch: 1.4 }
const DRAWN_TEAM_ATTRIBUTES = { positions: { defense: 1, midfield: 2, attack: 1 }, skill: 8, pace: 7 }

function PlayersToMark() {
  const [marked, setMarked] = React.useState<readonly string[]>(["Dudu"])
  return (
    <ListGroup title="Quem sai? Escolha 2">
      {[
        { name: "Dudu", initials: "DU" },
        { name: "Marcão", initials: "MA" },
        { name: "Rafa Nogueira", initials: "RN" },
      ].map(({ name, initials }) => (
        <PlayerCheckRow
          key={name}
          name={name}
          initials={initials}
          isChecked={marked.includes(name)}
          onChange={(isMarked) => setMarked(isMarked ? [...marked, name] : marked.filter((other) => other !== name))}
        />
      ))}
    </ListGroup>
  )
}

function DrawnTeam(balance: DrawBalanceProps) {
  return (
    <div className="flex flex-col gap-2">
      <SectionTitle title={<span className="flex items-center gap-2"><Vest color="yellow" size="lg" />Time Amarelo</span>} />
      <DrawBalance {...balance} />
      <ListGroup>
        <ListRow height="tall" start={<PlayerAvatar initials="DU" />} title="Dudu" meta={<>ELO <Num>1176</Num></>} onClick={() => {}} />
        <ListRow height="tall" start={<PlayerAvatar initials="CA" tone="light" />} title="Caio" meta={<>ELO <Num>1304</Num></>} onClick={() => {}} />
      </ListGroup>
    </div>
  )
}

const VEST_PALETTE = [
  { name: "Amarelo", hex: "#F2C200" },
  { name: "Vermelho", hex: "#D93636" },
  { name: "Preto", hex: "#1C1426" },
  { name: "Azul", hex: "#2F6FD6" },
  { name: "Branco", hex: "#FFFFFF" },
  { name: "Verde", hex: "#2E9E4F" },
  { name: "Laranja", hex: "#F07A1A" },
  { name: "Rosa", hex: "#E85AA0" },
  { name: "Roxo", hex: "#7A3FC2" },
  { name: "Azul-claro", hex: "#6CC5F0" },
  { name: "Cinza", hex: "#8E8A99" },
]

const FREE_VESTS = [
  { name: "Creme", hex: "#FFF6D6" },
  { name: "Azul-marinho", hex: "#0A1A3A" },
  { name: "Verde-limão", hex: "#B6E02E" },
]

const VEST_SET: VestItem[] = [
  { name: "Amarelo", hex: "#F2C200", isDefault: true },
  { name: "Vermelho", hex: "#D93636", isDefault: true },
  { name: "Preto", hex: "#1C1426", isDefault: true },
  { name: "Creme do colete velho que o Sandro trouxe em 2019", hex: "#FFF6D6", isDefault: false },
  { name: "Rosadochurrascodofimdeanodapeladadequintanaquadradovizinho", hex: "#E85AA0", isDefault: false },
]

function Vests({ initialValue, errors, disabled }: { initialValue: VestItem[]; errors?: VestSetErrors; disabled?: boolean }) {
  const [value, setValue] = React.useState(initialValue)
  return (
    <VestSetEditor
      label="Coletes"
      palette={VEST_PALETTE}
      value={value}
      onChange={setValue}
      validate={checkNewVest}
      errors={errors}
      disabled={disabled}
    />
  )
}

/** No app quem confere é o contrato da API. */
function checkNewVest(vests: VestItem[]): VestSetErrors {
  const last = vests.length - 1
  const { name, hex } = vests[last]
  const isHex = /^#[0-9A-F]{6}$/.test(hex)
  if (name && isHex) return {}
  return { items: { [last]: { name: name ? undefined : "Dá um nome para a cor.", hex: isHex ? undefined : "Escolha uma cor válida." } } }
}

const YELLOW = VEST_PALETTE[0]
const OTHER_TEAMS = [
  { name: "Time Preto", vest: VEST_PALETTE[2] },
  { name: "Time Vermelho", vest: VEST_PALETTE[1] },
]

function TeamVest({ initialValue, ...props }: { initialValue: { name: string; hex: string }; addLabel: string; addHint?: string }) {
  const [color, setColor] = React.useState(initialValue)
  return (
    <VestPicker
      label="Cor do time"
      vests={VEST_SET}
      value={color}
      otherTeams={OTHER_TEAMS}
      onChoose={setColor}
      {...props}
      palette={VEST_PALETTE}
      validate={(vest) => checkNewVest([{ ...vest, isDefault: false }]).items?.[0] ?? {}}
      comparableName={(name) => name.trim().toLowerCase()}
      onAdd={setColor}
    />
  )
}

const WAITING_PLAYERS: PickerSection[] = [
  {
    title: "Time Azul",
    vestHex: "#2F6FD6",
    players: [
      { id: "jo", name: "João", initials: "J" },
      { id: "du", name: "Dudu", fullName: "Eduardo Conceição", initials: "D" },
      { id: "sa", name: "Sandro", initials: "S" },
    ],
  },
  {
    title: "Time Creme do colete velho que o Sandro trouxe em 2019",
    vestHex: "#FFF6D6",
    players: [{ id: "lo", name: "Zé do Churrasco da Vila Madalena 2026", initials: "ZM" }],
  },
]

/** Quem não pode ser escolhido fica na lista com o motivo. */
const ENTERING_PLAYERS: PickerSection[] = [
  { title: "Na fila", players: [{ id: "be", name: "Bento", initials: "B" }] },
  { title: "Times esperando", players: [{ id: "lu", name: "Lucas", initials: "L", meta: "Time Preto" }] },
  {
    title: "Goleiros",
    players: [{ id: "ma", name: "Marcão", initials: "M", meta: "Para pôr no gol, use Trocar goleiro", disabled: true }],
  },
]

function GuestGoalkeeper(props: { sections?: PickerSection[]; disabled?: boolean; searchable?: boolean }) {
  return <PlayerPicker label="Goleiro convidado" sections={WAITING_PLAYERS} emptyMessage="Ninguém esperando." onChoose={() => {}} {...props} />
}

function Address({ initialValue, errors }: { initialValue: { address: string; mapsUrl: string }; errors?: { mapsUrl: string } }) {
  const [value, setValue] = React.useState(initialValue)
  return <AddressField {...value} onChange={(change) => setValue({ ...value, ...change })} errors={errors} />
}

type StepperExampleProps = Pick<React.ComponentProps<typeof NumberStepper>, "label" | "description" | "min" | "max" | "readOnly"> & {
  initialValue: number
}

/** No app o texto do erro vem do contrato da API. */
function Stepper({ initialValue, ...props }: StepperExampleProps) {
  const [value, setValue] = React.useState<number | null>(initialValue)
  const [committed, setCommitted] = React.useState<number | null>(initialValue)
  const isOutOfRange = committed === null || committed < props.min || committed > props.max
  return (
    <NumberStepper
      {...props}
      value={value}
      onChange={setValue}
      onCommit={setCommitted}
      error={isOutOfRange ? `Use um número inteiro, entre ${props.min} e ${props.max}.` : undefined}
    />
  )
}

function GoalkeeperChoice({ initialValue, disabled }: { initialValue?: string; disabled?: boolean }) {
  const [value, setValue] = React.useState(initialValue)
  return (
    <OptionCardGroup aria-label="Goleiros" value={value} onChange={setValue} disabled={disabled}>
      <OptionCard
        value="fixed"
        icon={iconPath("goalkeeper")}
        title="Fixo por lado"
        description="Os goleiros ficam no gol a noite toda, cada um num lado."
      />
      <OptionCard
        value="per_team"
        icon={iconPath("goalkeeper")}
        title="Um por time"
        description="Cada time tem o seu goleiro e ele roda com o time."
      />
    </OptionCardGroup>
  )
}

function FreeColor() {
  const [color, setColor] = React.useState("#0A1A3A")
  return <ColorPicker label="Cor" palette={VEST_PALETTE} taken={["#F2C200", "#D93636"]} value={color} onChange={setColor} />
}

const CREST = { name: "Racha do Bolinha", color: "#2F6FD6", initialsColor: "#FFFFFF" }
const EMBLEM = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M20 3 35 9v11c0 9-7 14-15 17C12 34 5 29 5 20V9z" fill="#B3262E"/><path d="M20 9v22" stroke="#fff" stroke-width="5"/></svg>')}`
const LONG_NAME = "Osamigosdofutebolderuadavilamadalena2026"

function Emblem({ currentUrl }: { currentUrl?: string }) {
  const [saved, setSaved] = React.useState(currentUrl)
  const [file, setFile] = React.useState<File | null>(null)

  function remove() {
    setSaved(undefined)
    setFile(null)
  }

  return <EmblemUpload label="Emblema" {...CREST} currentUrl={saved} file={file} onFileChange={setFile} onRemove={remove} />
}

function GroupAddress({ initialValue, error }: { initialValue: string; error?: string }) {
  const [slug, setSlug] = React.useState(initialValue)
  return <TextField label="Endereço do grupo" leading="meujogo.app/g/" value={slug} onChange={setSlug} error={error} />
}

function GameTime({ initialValue, ...props }: { initialValue: DateTimeValue } & Pick<DateTimeFieldProps, "errors" | "disabled">) {
  const [value, setValue] = React.useState(initialValue)
  return <DateTimeField {...props} {...value} onChange={(change) => setValue({ ...value, ...change })} />
}

/** No app a conta do contraste, a sugestão e a cor das iniciais vêm de `@meujogo/engines`. */
function GroupColor({ initialValue = "#F2C200", disabled }: { initialValue?: string; disabled?: boolean }) {
  const [color, setColor] = React.useState(initialValue)
  const isFaded = color === "#F2C200"
  return (
    <ColorPicker
      label="Cor de destaque"
      swatch="dot"
      palette={GROUP_PALETTE}
      value={color}
      onChange={setColor}
      onRemove={() => setColor("")}
      error={isFaded ? "Essa cor some no fundo claro. Que tal esta?" : undefined}
      suggestion={isFaded ? "#A88700" : undefined}
      disabled={disabled}
    />
  )
}

const INVITE_URL = "https://meujogo.app/invite/k3VtQm8ZxR0aYpL6wNfJ2sHcTbE9uGdXoI1vKqWzM4A"

function ApprovalSwitch({ disabled }: { disabled?: boolean }) {
  const [isOn, setIsOn] = React.useState(true)
  return (
    <SwitchField
      label="Aprovar quem entra"
      description="Novos membros esperam você liberar."
      isOn={isOn}
      onChange={setIsOn}
      disabled={disabled}
    />
  )
}

function ChosenPlayer() {
  const [chosen, setChosen] = React.useState("Dudu")
  return (
    <ListGroup title="Qual desses é você?">
      {["Dudu", "Guga", "Marcão"].map((name) => (
        <ListRow
          key={name}
          height="tall"
          start={<PlayerAvatar initials={name[0] ?? ""} />}
          title={name}
          meta={name === "Marcão" ? "Goleiro" : "Linha"}
          selected={chosen === name}
          onClick={() => setChosen(name)}
        />
      ))}
    </ListGroup>
  )
}

const GROUP_PALETTE = [
  { name: "Vermelho", hex: "#D93636" },
  { name: "Mostarda", hex: "#A67C00" },
  { name: "Verde", hex: "#2E8B3D" },
  { name: "Azul", hex: "#2F6FD6" },
]

/* ------------------------------------------------------------------ */
/* Seção                                                               */
/* ------------------------------------------------------------------ */

export function ScreenPatterns() {
  return (
    <Section
      id="screen-patterns"
      n="09 · Padrões de tela"
      title="Padrões de tela"
      lead={
        <>
          As peças compostas das telas do app, em <Code>@meujogo/ui/components/mj/*</Code>. O roxo conduz, a tela fica limpa: um herói por tela,
          listas em linhas, no máximo duas cores vivas.
        </>
      }
    >
      <Block title="Composições" note="O topo do Início e a partida ao vivo na visão do operador, montados só com as peças abaixo. Toque nos jogadores para marcar e em Desfazer último para voltar.">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <DashboardTop />
          <LiveMatch />
        </div>
      </Block>

      <Block title="Topo raiz" note={<>O mesmo nas cinco abas: o logo de 48 px, o divisor e a troca de grupo, com o escudo de 24 px, o nome e a seta. O logo não é botão. O escudo vai em <Code>crest</Code>; sem ele, as iniciais do grupo. Nome longo termina em reticências. Com a fonte do navegador maior, só o nome cresce; até 240 px de largura, o divisor e o escudo saem para o nome caber. Recolhido na rolagem: o título sai e a linha ganha hairline. O sino só existe com <Code>onNotifications</Code>; na página, <Code>sticky</Code> prende a linha de cima e deixa o título rolar.</>}>
        <Demo>
          <Phone>
            <RootHeader
              group="Racha do Bolinha"
              crest={<GroupCrest {...CREST} size={24} />}
              notifications={3}
              onNotifications={() => {}}
              avatar={<PlayerAvatar initials="RF" size={32} />}
              onProfile={() => {}}
              title="Próximo jogo"
              meta={
                <span className="flex flex-wrap items-center gap-x-2">
                  <span>Terça, 10/11 · 20h · Arena Vila Madalena</span>
                  <a href="#screen-patterns" className="inline-flex items-center gap-1 font-semibold text-ink">
                    <Icon path={iconPath("location-outline")} className="size-[15px]" />
                    Como chegar
                  </a>
                </span>
              }
            />
            <div className="h-4" />
          </Phone>
          <Phone>
            <RootHeader
              group="Society da firma e dos amigos do Tadeu"
              crest={<GroupCrest {...CREST} size={24} />}
              notifications={12}
              onNotifications={() => {}}
              avatar={<PlayerAvatar initials="RF" size={32} />}
              collapsed
            />
          </Phone>
          <Phone>
            <RootHeader
              group={LONG_NAME}
              avatar={<PlayerAvatar initials="RF" size={32} />}
              onProfile={() => {}}
              title="Grupo"
              meta="Temporada 2026"
            />
            <div className="h-4" />
          </Phone>
          <Phone>
            <RootHeader group={LONG_NAME} avatar={<PlayerAvatar initials="RF" size={32} />} onProfile={() => {}} collapsed />
          </Phone>
        </Demo>
      </Block>

      <Block title="Troca de grupo" note="Os grupos da conta com escudo ou iniciais e o papel em cada um. O grupo aberto fica em roxo 6% com o check. Na tela, dentro do Sheet aberto pelo topo raiz.">
        <Demo>
          <Phone className="rounded-xl">
            <GroupSwitcher groups={MY_GROUPS} current="racha-do-bolinha" onSelect={() => {}} />
          </Phone>
          <Phone className="rounded-xl">
            <GroupSwitcher groups={MY_GROUPS.slice(0, 1)} current="racha-do-bolinha" onSelect={() => {}} />
          </Phone>
          <GroupSwitcherSheet />
        </Demo>
      </Block>

      <Block title="Topo de detalhe" note={<>Telas empilhadas: voltar redondo em roxo 10%, título centrado, no máximo uma ação. Sem <Code>onBack</Code>, o voltar não aparece.</>}>
        <Demo>
          <Phone>
            <DetailHeader
              title="Sessão de terça"
              subtitle="10/11 · Arena Vila Madalena"
              onBack={() => {}}
              action={<HeaderButton icon={iconPath("share-outline")} label="Compartilhar" />}
            />
          </Phone>
          <Phone>
            <DetailHeader
              title="Racha do Bolinha"
              subtitle="Convite"
              action={<HeaderButton icon={iconPath("sign-out")} label="Sair" />}
            />
          </Phone>
        </Demo>
      </Block>

      <Block title="Avatar que abre a conta" note={<>O <Code>ProfileButton</Code> do topo raiz, também solto para quem está sem grupo: 32 px visíveis, 44 px de área de toque.</>}>
        <Demo>
          <Phone>
            <div className="flex h-topbar items-center justify-end gap-3 bg-surface px-4">
              <HeaderButton icon={iconPath("sign-out")} label="Sair" />
              <ProfileButton avatar={<PlayerAvatar initials="RF" size={32} />} onClick={() => {}} />
            </div>
          </Phone>
        </Demo>
      </Block>

      <Block title="Topo imersivo" note="Dentro do bloco roxo de ponta a ponta; a folha branca de raio 24 sobe 24 px sobre ele. Título e subtítulo compridos terminam em reticências entre os dois botões.">
        <Demo>
          <Phone className="bg-surface">
            <ImmersiveBlock className="pb-12">
              <ImmersiveHeader
                title="Partida 4 de 6"
                subtitle="Racha do Bolinha · terça"
                onBack={() => {}}
                action={<HeaderButton tone="immersive" icon={iconPath("more-vertical")} label="Mais opções" />}
              />
            </ImmersiveBlock>
            <ImmersiveSheet>
              <FilterPills label="Visão da partida" options={LIVE_TABS} value="score" onChange={() => {}} />
            </ImmersiveSheet>
          </Phone>
          <Phone className="bg-surface">
            <ImmersiveBlock className="pb-12">
              <ImmersiveHeader
                title="Sessão de terça"
                subtitle="10/11 · Centro Esportivo Municipal Professor Antônio Carlos"
                onBack={() => {}}
                action={<HeaderButton tone="immersive" icon={iconPath("share")} label="Compartilhar" />}
              />
            </ImmersiveBlock>
          </Phone>
        </Demo>
      </Block>

      <Block title="Faixa da simulação" note="Em toda tela do modo de teste, acima do topo. Fica presa no alto da janela, também com uma folha ou um diálogo aberto.">
        <Demo>
          <Phone className="bg-surface">
            <SimulationBanner />
            <ImmersiveBlock className="pb-12">
              <ImmersiveHeader title="Partida 1" subtitle="Racha do Bolinha" onBack={() => {}} />
            </ImmersiveBlock>
          </Phone>
        </Demo>
      </Block>

      <Block title="Conexão" note="Faixa neutra, sem cor viva, com o estado escrito. Com a internet no lugar, ela não aparece.">
        <Demo>
          <ConnectionStatus kind="reconnecting">Reconectando…</ConnectionStatus>
          <ConnectionStatus kind="offline">Sem conexão. O placar volta quando a internet voltar.</ConnectionStatus>
          <ConnectionStatus kind="offline">Sem conexão. Pode marcar: os lances vão quando a internet voltar.</ConnectionStatus>
          <ConnectionStatus kind="offline">Sem conexão · 2 lances para enviar</ConnectionStatus>
          <ConnectionStatus kind="sending">Enviando 2 lances…</ConnectionStatus>
        </Demo>
      </Block>

      <Block title="Herói" note="Um por tela, raio 20, padrão branco saindo de um canto, o número-chave e no máximo uma ação. O par de resposta é a única exceção, com &quot;Estou lesionado&quot; embaixo dele, no mesmo contorno.">
        <Demo>
          <div className="mx-auto flex w-full max-w-[358px] flex-col gap-4">
            <Hero
              action={
                <>
                  <HeroAction>
                    <Icon path={iconPath("check")} />
                    Vou jogar
                  </HeroAction>
                  <HeroAction variant="outline">Não vou</HeroAction>
                </>
              }
            >
              <div>
                <HeroNumber value="12" label="de linha confirmados" />
                <p className="mt-1 text-sm text-white/80">
                  <Num>3</Num> times fechados · <Num>1</Num> na fila
                </p>
              </div>
              <div className="flex items-center gap-2">
                <HeroPill>
                  Goleiros <Num className="font-bold">2/2</Num>
                </HeroPill>
                <HeroPill>
                  Total <Num className="font-bold">14</Num> de <Num className="font-bold">19</Num>
                </HeroPill>
              </div>
            </Hero>
            <Hero>
              <HeroNumber value="12" label="de linha confirmados" />
              <div className="flex flex-col gap-2">
                <p className="text-base font-bold">Você vai?</p>
                <div className="flex items-center gap-2">
                  <HeroAction>
                    <Icon path={iconPath("check")} />
                    Vou jogar
                  </HeroAction>
                  <HeroAction variant="outline">Não vou</HeroAction>
                </div>
                <HeroAction variant="outline">
                  <Icon path={iconPath("injured")} />
                  Estou lesionado
                </HeroAction>
              </div>
            </Hero>
            <Hero>
              <HeroNumber value="13" label="de linha confirmados" />
              <div className="flex items-center justify-between gap-3">
                <p className="text-base font-bold">Você vai jogar</p>
                <HeroAction variant="outline">Mudar</HeroAction>
              </div>
            </Hero>
            <Hero pattern="rhythm" action={<HeroAction>Ver ao vivo</HeroAction>}>
              <HeroNumber value={<>3 <span className="font-body text-xl font-semibold">de</span> 6</>} label="partidas jogadas" />
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full w-1/2 rounded-full bg-white" />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Partida 4 em andamento</span>
                <LiveBadge pulse={false} />
              </div>
            </Hero>
          </div>
        </Demo>
      </Block>

      <Block title="Selo ao vivo e colete" note="O vermelho ao vivo só existe no selo e no ponto da linha ao vivo. O colete é sempre o ícone na cor real, ao lado do nome; o branco leva fio, o preto ganha fio no escuro. Uma cor livre, em hex, ganha fio só no tema em que ela some. No placar e no campeão ele vem no círculo de 72 px do VestDisc.">
        <Demo>
          <div className="flex flex-wrap items-center gap-4">
            <LiveBadge />
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 font-num text-lg font-semibold text-foreground">
              1 × 2 <LiveDot />
            </span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            {VEST_COLORS.map((c) => (
              <span key={c} className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <Vest color={c} />
                {VEST_NAMES[c]}
              </span>
            ))}
            {FREE_VESTS.map(({ name, hex }) => (
              <span key={hex} className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                <Vest hex={hex} />
                {name}
              </span>
            ))}
          </div>
          <div className="flex items-end gap-4">
            <Vest color="white" size="sm" />
            <Vest color="white" size="lg" />
            <span className="relative flex gap-3 overflow-hidden rounded-xl bg-hero p-3">
              {VEST_COLORS.map((c) => (
                <span key={c} className="flex size-12 items-center justify-center rounded-full bg-on-hero-12">
                  <Vest color={c} size="lg" onHero className="size-8" />
                </span>
              ))}
            </span>
          </div>
          <div className="flex w-fit gap-3 rounded-xl bg-hero p-3">
            <VestDisc vest={{ color: "red" }} />
            <VestDisc vest={{ color: "black" }} />
          </div>
        </Demo>
      </Block>

      <Block title="Placar e cronômetro" note="O cronômetro é controlado: pausado, o rótulo diz Pausado e o trilho para. O botão tem 36 px e área de toque de 44. O colete que some no roxo ganha o círculo branco, sem contorno. Os autores dos gols ocupam sempre três linhas, uma por jogador; o +N leva à Linha do tempo.">
        <Demo>
          <div className="relative overflow-hidden rounded-2xl bg-hero px-4 py-6">
            <BrandPattern pattern="impulse" fade="diagonal" position="-top-10 -right-[60px] size-[400px]" />
            <div className="relative flex flex-col gap-4">
              <Scoreboard
                home={{ color: "black", name: "Time Preto", goals: 1, scorers: [GUGA] }}
                away={{ color: "yellow", name: "Time Amarelo", goals: 2, scorers: [RAFA, DUDU] }}
                onShowScorers={() => {}}
              />
              <div className="flex flex-wrap justify-center gap-6">
                <LiveMatchTimer />
                <LiveMatchTimer start={262} initiallyPaused />
              </div>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-2xl bg-hero px-4 py-6">
            <BrandPattern pattern="impulse" fade="diagonal" position="-top-10 -right-[60px] size-[400px]" />
            <Scoreboard
              className="relative"
              home={{ hex: "#5B1A2E", name: "Time Vinho", goals: 10, scorers: CROWDED_SCORERS }}
              away={{ color: "white", name: "Time Branco", goals: 0 }}
              onShowScorers={() => {}}
            />
          </div>
        </Demo>
      </Block>

      <Block title="Navegação inferior" note="Branca, hairline em cima, cinco itens. Ativo com ícone cheio sobre pílula roxo 10%; inativo em contorno. No app, linkComponent recebe o link do roteador.">
        <Demo>
          <Phone className="rounded-xl">
            <BottomNav active="home" />
          </Phone>
          <Phone className="rounded-xl">
            <BottomNav active="game" />
          </Phone>
        </Demo>
      </Block>

      <Block title="Listas" note="Linhas num contêiner branco de raio 16 com hairline recuada. A linha do usuário em roxo 6%; estados em chip neutro com o estado escrito; ponto verde para confirmado, neutro para quem não vai.">
        <Demo>
          <div className="flex flex-col gap-5">
            <ListGroup title="Goleiros">
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="M" />}
                title="Marcão"
                meta={<>Goleiro fixo · ELO <Num>1342</Num></>}
                end={<StatusChip dot="confirmed">Confirmado</StatusChip>}
              />
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="J" tone="light" />}
                title="Juninho"
                meta={<>Goleiro fixo · ELO <Num>1198</Num></>}
                end={<StatusChip dot="confirmed">Confirmado</StatusChip>}
              />
            </ListGroup>
            <ListGroup title="Linha">
              <ListRow
                height="tall"
                self
                start={<PlayerAvatar initials="RF" />}
                title="Rodrigo Ferraz"
                meta={<>Você · ELO <Num>1287</Num></>}
                end={<StatusChip icon={iconPath("no-answer")}>Sem resposta</StatusChip>}
              />
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="I" />}
                title="Igor"
                meta={<>ELO <Num>1098</Num></>}
                end={<StatusChip icon={iconPath("queue")}><Num className="font-bold">1º</Num> na fila</StatusChip>}
              />
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="L" />}
                title="Lucão"
                meta={<>ELO <Num>1211</Num></>}
                end={<StatusChip icon={iconPath("injured")}>Lesionado</StatusChip>}
              />
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="BS" />}
                title="Bruno Sapo"
                meta={<>ELO <Num>1063</Num></>}
                end={<StatusChip dot="absent">Não vai</StatusChip>}
              />
              <ListRow
                height="tall"
                start={<PlayerAvatar initials="" />}
                title="..."
                meta={<>Nome sem letra nem número · ELO <Num>1200</Num></>}
              />
            </ListGroup>
          </div>
          <div className="flex flex-col gap-5">
            <ListGroup title="Grupo" action={<a href="#screen-patterns">Editar</a>}>
              <ListRow start={<Icon path={iconPath("season")} className="size-5 text-ink" />} title="Temporada 2026" end={<Num className="text-muted-foreground">18 jogos</Num>} chevron onClick={() => {}} />
              <ListRow start={<Icon path={iconPath("group")} className="size-5 text-ink" />} title="Jogadores" end={<Num className="text-muted-foreground">19</Num>} chevron onClick={() => {}} />
              <ListRow start={<Icon path={iconPath("invite")} className="size-5 text-ink" />} title="Convidar para o grupo" chevron href="#screen-patterns" />
            </ListGroup>
          </div>
        </Demo>
      </Block>

      <Block title="Linha escolhida" note={<>Com <Code>selected</Code>, a linha fica em roxo 6% com o check no fim.</>}>
        <Demo>
          <ChosenPlayer />
        </Demo>
      </Block>

      <Block title="Linha que cresce" note={<>Com <Code>height="auto"</Code>, a explicação longa quebra em vez de cortar.</>}>
        <Demo>
          <ListGroup>
            <ListRow height="auto" title="Jogar assim" meta="Ninguém fica registrado no gol." chevron onClick={() => {}} />
            <ListRow
              height="auto"
              title="Troca"
              meta="Um jogador de linha vai para o gol e alguém da espera entra no lugar dele."
              chevron
              onClick={() => {}}
            />
          </ListGroup>
        </Demo>
      </Block>

      <Block title="Linha com erro" note="O texto fica embaixo da linha e o leitor de tela o lê junto com ela.">
        <Demo>
          <ListGroup>
            <ListRow start={<Vest hex="#F2C200" size="lg" />} title="Time Amarelo" error="Escolha uma cor válida." onClick={() => {}} />
            <ListRow start={<Vest hex="#1C1426" size="lg" />} title="Time Preto" onClick={() => {}} />
          </ListGroup>
        </Demo>
      </Block>

      <Block title="Pedidos de entrada" note="Quem pede, como quem, e as duas respostas na linha: Aprovar secundário e Recusar em rosa-tinta. No celular os botões descem para baixo do nome. Enquanto uma resposta está a caminho, as outras esperam.">
        <Demo>
          <ListGroup title="Pendentes">
            <JoinRequestRow name="Igor Matos" initials="IM" detail="Jogador: Igão" onApprove={() => {}} onDecline={() => {}} />
            <JoinRequestRow name={LONG_NAME} initials="O" detail="Sou novo · Goleiro" onApprove={() => {}} onDecline={() => {}} />
          </ListGroup>
          <ListGroup title="Pendentes">
            <JoinRequestRow name="Igor Matos" initials="IM" detail="Jogador: Igão" onApprove={() => {}} onDecline={() => {}} answering="approve" disabled />
            <JoinRequestRow name="Bia Rocha" initials="BR" detail="Sou novo · Linha" onApprove={() => {}} onDecline={() => {}} disabled />
          </ListGroup>
        </Demo>
      </Block>

      <Block title="Link de convite" note="O link só se lê e fica todo marcado com o foco. Compartilhar é a ação principal; gerar outro anula este, e a tela pede confirmação.">
        <Demo>
          <div className="rounded-xl bg-surface p-4">
            <InviteLinkCard url={INVITE_URL} shareHref="https://wa.me/" onCopy={() => {}} onReplace={() => {}} />
          </div>
        </Demo>
      </Block>

      <Block title="Liga e desliga" note="O rótulo e a explicação à esquerda, o interruptor à direita.">
        <Demo>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <ApprovalSwitch />
            <ApprovalSwitch disabled />
          </div>
        </Demo>
      </Block>

      <Block title="Filtros" note="Pílulas com a contagem em Rajdhani; sempre uma escolhida, em roxo cheio. Quando não cabem, a fila rola de lado. As setas do teclado andam entre elas. Desabilitadas enquanto a escolha está sendo aplicada.">
        <Demo>
          <div className="flex flex-col gap-4">
            <PlayerFilters />
            <FilterPills label="Filtrar jogadores, desabilitado" options={PLAYER_FILTERS} value="active" onChange={() => {}} disabled />
          </div>
        </Demo>
      </Block>

      <Block title="Escolha e atributos de jogo" note="Uma entre poucas opções curtas, em pílulas da mesma largura; com columns, em duas colunas quando não cabem numa linha. A descrição diz o que a opção marcada muda. Os atributos são três escolhas de três níveis; com whenChosenAgain, tocar de novo desmarca ou confirma.">
        <Demo>
          <div className="flex flex-col gap-6 rounded-xl bg-surface p-4">
            <PositionChoice />
            <ReasonChoice />
            <TypeChoice />
            <Rating initialValue={{ skill: "medium", fieldPosition: "midfield", pace: "medium" }} />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <Rating initialValue={{}} whenChosenAgain="clear" />
          </div>
        </Demo>
      </Block>

      <Block title="Número com passos" note="Inteiro com menos e mais, em Rajdhani. O campo só recebe algarismos: vírgula, ponto, sinal e letra não entram, nem colados. As setas do teclado contam de um em um; Home e End vão aos limites. O número digitado fora da faixa fica como está, com o erro embaixo.">
        <Demo>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <Stepper label="Jogadores de linha por time" description="De 3 a 11." min={3} max={11} initialValue={4} />
            <Stepper label="Jogadores de linha por time" description="De 3 a 11." min={3} max={11} initialValue={2} />
            <Stepper label="Duração do jogo" description="De 20 a 300 minutos." min={20} max={300} initialValue={75} readOnly />
          </div>
        </Demo>
      </Block>

      <Block title="Cartão de opção" note="Escolha única quando a opção precisa de explicação. A escolhida ganha borda e ponto roxos; pode começar sem nenhuma. O Tab para uma vez no grupo e as setas trocam a opção.">
        <Demo>
          <GoalkeeperChoice initialValue="fixed" />
          <GoalkeeperChoice />
          <GoalkeeperChoice initialValue="per_team" disabled />
        </Demo>
      </Block>

      <Block title="Avaliar vários jogadores" note="Os três atributos na própria linha, para avaliar o grupo sem abrir um jogador por vez. Tocar em um nível, mesmo no que já está marcado, deixa a avaliação para salvar, e a linha escreve isso.">
        <Demo>
          <PlayersToRate />
          <PlayersToRate disabled />
        </Demo>
      </Block>

      <Block title="Envio de imagem" note="A foto do jogador: a prévia redonda usa o corte quadrado e central que o servidor faz. O emblema do grupo tem recorte próprio, abaixo. Aceita JPEG, PNG e WebP de até 5 MB; o erro fica ligado ao campo.">
        <Demo>
          <div className="flex flex-col gap-6 rounded-xl bg-surface p-4">
            <Upload label="Foto" initials="DU" />
            <Upload label="Foto" initials="LU" error="Só imagem, até 5 MB." />
            <Upload label="Foto" initials="GU" disabled />
          </div>
        </Demo>
      </Block>

      <Block title="Escudo do grupo" note="O emblema ou, sem ele, as iniciais sobre a cor do grupo; sem cor, o roxo do app. Quadrado, em 24, 40, 56 e 80 px. O emblema com transparência ganha fundo branco. A cor do grupo só existe aqui, na prévia e na amostra pequena de onde ela é escolhida ou lida.">
        <Demo>
          <div className="flex flex-wrap items-center gap-4 rounded-xl bg-surface p-4">
            <GroupCrest {...CREST} size={24} />
            <GroupCrest {...CREST} />
            <GroupCrest {...CREST} emblem={EMBLEM} size={56} />
            <GroupCrest name="Pelada de quinta" size={56} />
            <GroupCrest name="🔥" color="#A67C00" initialsColor="#1C1426" size={56} />
            <GroupCrest {...CREST} emblem="/nao-existe.webp" size={80} />
          </div>
        </Demo>
      </Block>

      <Block title="Emblema com recorte" note="Depois de escolher, a pessoa enquadra num quadrado com o dedo, o mouse ou as setas, e aproxima com a pinça, a roda ou o controle. Cancelar deixa o emblema como estava; o que sobe é o recorte. Tirar emblema só aparece quando há um, e o foco passa para a escolha da imagem.">
        <Demo>
          <div className="flex flex-col gap-6 rounded-xl bg-surface p-4">
            <Emblem />
            <Emblem currentUrl={EMBLEM} />
          </div>
        </Demo>
      </Block>

      <Block title="Texto com começo fixo" note={<>O <Code>leading</Code> do <Code>TextField</Code> fica dentro do campo, em muted, e não se edita. O anel de foco e o de erro envolvem os dois.</>}>
        <Demo>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <GroupAddress initialValue="racha-do-bolinha" />
            <GroupAddress initialValue="pelada-de-quinta" error="Esse endereço já tem dono. Tenta outro." />
          </div>
        </Demo>
      </Block>

      <Block title="Dia e hora" note="Os controles são os do navegador, com o teclado e o seletor de cada aparelho. No computador, o ícone abre o seletor. O erro fica embaixo dos dois e aponta para o campo dele. Na letra grande, a hora desce para a outra linha.">
        <Demo>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <GameTime initialValue={{ date: "", time: "" }} />
            <GameTime initialValue={{ date: "2026-11-10", time: "20:30" }} errors={{ time: "Já tem um jogo marcado neste dia e hora." }} />
            <GameTime initialValue={{ date: "2026-11-10", time: "20:30" }} disabled />
          </div>
        </Demo>
      </Block>

      <Block title="Dados para leitura" note="O que está salvo, para quem não edita: rótulo à esquerda e valor à direita, em até metade da linha. Número em Rajdhani.">
        <Demo>
          <DetailList>
            <DetailRow label="Quem fica depois da 2ª partida">Quem ganhou</DetailRow>
            <DetailRow label="Times no máximo" isNumber>4</DetailRow>
            <DetailRow label="Endereço do grupo">meujogo.app/g/racha-do-bolinha</DetailRow>
          </DetailList>
        </Demo>
      </Block>

      <Block title="Conteúdo recolhido" note="Para o que poucos procuram, no fim da tela: fechado por padrão, título neutro em Manrope 14 e a seta. A linha inteira abre, com 44 px.">
        <Demo>
          <Disclosure title="Configuração do jogo">
            <DetailList>
              <DetailRow label="Duração da partida" isNumber>10 min</DetailRow>
              <DetailRow label="Quem sobra">Só substituição</DetailRow>
            </DetailList>
          </Disclosure>
        </Demo>
      </Block>

      <Block title="Cor do grupo" note={<>O seletor de cor com círculos no lugar dos coletes. A cor que some em um dos fundos do app traz a mensagem, a mais próxima que passa e Usar esta. Durante o salvamento, <Code>disabled</Code> bloqueia a escolha e o código continua com o foco. Com <Code>onRemove</Code>, Tirar cor aparece enquanto há uma cor.</>}>
        <Demo>
          <div className="rounded-xl bg-surface p-4">
            <GroupColor />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <GroupColor initialValue="#2F6FD6" disabled />
          </div>
        </Demo>
      </Block>

      <Block title="Prévia da identidade" note="O topo do app e o card do WhatsApp com o que está na tela, salvo ou não.">
        <Demo>
          <IdentityPreview {...CREST} address="meujogo.app/g/racha-do-bolinha" />
          <IdentityPreview name={LONG_NAME} emblem={EMBLEM} address={`meujogo.app/g/${LONG_NAME.toLowerCase()}`} />
        </Demo>
      </Block>

      <Block title="Endereço" note="Endereço em texto e link do mapa colado, sem busca nem pino. Só o link do mapa se diz opcional no rótulo, que o leitor de tela também lê. Cada erro fica ligado ao seu campo.">
        <Demo>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <Address initialValue={{ address: "Rua Fradique Coutinho, 1187, Vila Madalena", mapsUrl: "https://maps.app.goo.gl/7kQ2" }} />
          </div>
          <div className="flex flex-col gap-5 rounded-xl bg-surface p-4">
            <Address initialValue={{ address: "", mapsUrl: "maps.app" }} errors={{ mapsUrl: "Cole um link que comece com http:// ou https://." }} />
          </div>
        </Demo>
      </Block>

      <Block title="Seletor de cor" note="A paleta com o nome escrito e uma cor livre pelo código ou pelo seletor do aparelho. A cor que já está em uso aparece, mas não se escolhe.">
        <Demo>
          <div className="rounded-xl bg-surface p-4">
            <FreeColor />
          </div>
        </Demo>
      </Block>

      <Block title="Jogo de coletes" note="As cores dos times, numeradas na ordem de uso, e as extras. Subir, descer, trocar de grupo e remover são botões, sem arrastar, e o foco acompanha a cor.">
        <Demo>
          <Vests initialValue={VEST_SET} />
          <Vests
            initialValue={VEST_SET.slice(0, 2)}
            errors={{ list: "Faltam cores: o grupo joga com até 3 times.", items: { 1: { name: "Já tem uma cor com esse nome." } } }}
          />
          <Vests initialValue={[]} disabled />
        </Demo>
      </Block>

      <Block title="Cor do time" note="No dia de jogo, as cores da quadra em Padrão e Extras. A de outro time aparece com o nome dele e não se escolhe; a atual leva borda e check, e fica no fim quando a quadra não a tem. O último botão abre a cor nova, e o texto dele muda com quem usa.">
        <Demo>
          <div className="rounded-xl bg-surface p-4">
            <TeamVest initialValue={YELLOW} addLabel="Adicionar cor à quadra" />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <TeamVest initialValue={FREE_VESTS[1]} addLabel="Usar outra cor" addHint="Vale só neste jogo." />
          </div>
        </Demo>
      </Block>

      <Block title="Escolha de jogador" note="Uma pessoa com um toque, em seções. A busca ignora acento e maiúscula e também acha pelo nome completo. Durante o envio, todas as linhas esperam e o foco do teclado continua onde estava. Quem não pode ser escolhido continua na lista, com o motivo.">
        <Demo>
          <div className="rounded-xl bg-surface p-4">
            <GuestGoalkeeper />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <GuestGoalkeeper sections={WAITING_PLAYERS.slice(0, 1)} disabled />
            <GuestGoalkeeper sections={WAITING_PLAYERS.slice(0, 1)} searchable={false} />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <GuestGoalkeeper sections={[]} />
          </div>
          <div className="rounded-xl bg-surface p-4">
            <GuestGoalkeeper sections={ENTERING_PLAYERS} />
          </div>
        </Demo>
      </Block>

      <Block title="Barra de ação" note="A ação principal fixa no rodapé enquanto o conteúdo rola. Além do dialog, é o único lugar com sombra.">
        <Demo>
          <Phone className="rounded-xl">
            <div className="h-24" />
            <ActionBar>
              <Button>Adicionar 18 jogadores</Button>
              <Button variant="ghost">Pular</Button>
            </ActionBar>
          </Phone>
        </Demo>
      </Block>

      <Block title="Equilíbrio do time" note="No sorteio, o resumo de cada time entre o nome e os jogadores: ELO médio e gols por partida e, quando os atributos vêm, a segunda linha. A linha quebra entre as partes, nunca no meio de uma.">
        <Demo>
          <DrawnTeam {...DRAWN_TEAM} />
          <DrawnTeam {...DRAWN_TEAM} attributes={DRAWN_TEAM_ATTRIBUTES} />
        </Demo>
      </Block>

      <Block title="Painel do operador" note="Na aba Marcar: um painel por time, goleiro primeiro, linhas de toque de 48 px. Embaixo, as ações secundárias e o encerrar em rosa-tinta. Depois do gol, a assistência é perguntada num sheet de baixo, que some em 5 s; fechar vale Sem assistência.">
        <Demo>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <TeamPanel color="red" name="Vermelho" goals={1}>
                {LINEUP.red.slice(0, 3).map((j) => (
                  <PlayerRow key={j.id} name={j.name} initials={j.initials} tone={j.tone} goalkeeper={j.goalkeeper} goals={INITIAL_GOALS[j.id]} onScore={() => {}} />
                ))}
              </TeamPanel>
              <TeamPanel color="yellow" name="Amarelo" goals={2}>
                {LINEUP.yellow.slice(0, 3).map((j) => (
                  <PlayerRow key={j.id} name={j.name} initials={j.initials} tone={j.tone} goalkeeper={j.goalkeeper} goals={INITIAL_GOALS[j.id]} onScore={() => {}} />
                ))}
              </TeamPanel>
            </div>
            <OperatorActions onOwnGoal={() => {}} onPenalty={() => {}} onUndo={() => {}} />
          </div>
          <div className="flex flex-col gap-4">
            <AssistStep />
            <OperatorActions onOwnGoal={() => {}} onPenalty={() => {}} onUndo={() => {}} undoDisabled />
          </div>
        </Demo>
      </Block>

      <Block title="Aviso do lance" note={<><Code>toastNotice</Code> conta o que aconteceu no pé da tela, sem ação, e deixa o toque passar para o que está embaixo. <Code>toastFailure</Code> diz no topo o que não deu certo, um embaixo do outro, por mais tempo.</>}>
        <Demo>
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => toastNotice("Gol de Rafa registrado", { icon: iconPath("goal") })}
          >
            Mostrar o aviso
          </Button>
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => toastFailure("Gol de Rafa não foi registrado. Sem conexão. Tenta de novo em instantes.")}
          >
            Mostrar a falha
          </Button>
        </Demo>
      </Block>

      <Block title="Linha do tempo" note="O lance mais novo em cima: minuto em Rajdhani, ícone roxo do tipo, o que aconteceu e o colete do time. O que falta completar fica numa linha embaixo. O lance que ainda não foi enviado leva a nuvem. Com onOpen, o toque na linha abre o lance e ela ganha a seta. Com blockedById, a linha continua ali, mas não abre, e o texto diz por quê.">
        <Demo>
          <ListGroup>
            <TimelineRow
              color="yellow"
              teamName="Amarelo"
              minute="7'"
              icon={iconPath("goal")}
              onOpen={() => {}}
              openLabel="Corrigir lance: Gol de Dudu"
            >
              Gol de Dudu · assist. Rafa
            </TimelineRow>
            <TimelineRow color="yellow" teamName="Amarelo" minute="5'" icon={iconPath("goal")} mark="pen">
              Gol de pênalti de Rafa
            </TimelineRow>
            <TimelineRow color="red" teamName="Vermelho" minute="4'" icon={iconPath("penalty")}>
              Pênalti de Maximiliano Albuquerque defendido por Juninho
            </TimelineRow>
            <TimelineRow
              color="red"
              teamName="Vermelho"
              minute="2'"
              icon={iconPath("goal")}
              action={
                <Button variant="ghost" className="h-11 px-0 text-sm">
                  Completar assistência
                </Button>
              }
            >
              Gol de Guga
            </TimelineRow>
            <TimelineRow color="yellow" teamName="Amarelo" minute="1'" icon={iconPath("goal")} isPending>
              Gol de Bento
            </TimelineRow>
            <TimelineRow color="red" teamName="Vermelho" icon={iconPath("goal")}>
              Gol contra de Teteu
            </TimelineRow>
          </ListGroup>
          <div className="flex flex-col gap-4">
            <p id="timeline-blocked" className="text-sm text-muted-foreground">
              Precisa de internet para corrigir os lances.
            </p>
            <ListGroup>
              <TimelineRow
                color="yellow"
                teamName="Amarelo"
                minute="7'"
                icon={iconPath("goal")}
                onOpen={() => {}}
                openLabel="Corrigir lance: Gol de Dudu"
                blockedById="timeline-blocked"
              >
                Gol de Dudu · assist. Rafa
              </TimelineRow>
            </ListGroup>
          </div>
        </Demo>
      </Block>

      <Block title="Tabela da temporada" note="Os jogadores por pontos. Vitórias, empates e derrotas ficam embaixo do nome, para os números caberem em 390 px. A linha de quem lê leva roxo 6% e diz você. Quem empata em tudo divide a posição, e quem empata em 1º divide também a coroa ouro. Com a temporada aberta, ela diz 1º lugar; encerrada, diz quem foi campeão.">
        <Demo>
          <PlayerStandingsTable label="Classificação da temporada" players={SEASON_PLAYERS} />
        </Demo>
      </Block>

      <Block title="Tabela da noite" note="Números em Rajdhani e a coroa ouro pequena no 1º lugar. Empatados em tudo dividem a posição e a coroa.">
        <Demo>
          <StandingsTable label="Classificação" teams={STANDINGS} />
          <StandingsTable label="Classificação com cocampeões" teams={CO_CHAMPIONS} />
          <StandingsTable compact label="Classificação curta" teams={STANDINGS} />
        </Demo>
      </Block>

      <Block title="Sessão encerrada" note="No bloco imersivo, quem ganhou, com a coroa e os pontos em ouro. Cocampeões dividem o bloco, cada um com o seu colete, e os pontos ficam em branco.">
        <Demo>
          <Phone className="bg-surface">
            <ImmersiveBlock pattern="rhythm">
              <ImmersiveHeader
                title="Sessão de terça"
                subtitle="10/11 · Arena Vila Madalena"
                onBack={() => {}}
                action={<HeaderButton tone="immersive" icon={iconPath("share")} label="Compartilhar" />}
              />
              <ChampionHero aria-label="Campeão: Time Vermelho" champions={[{ id: "red", color: "red", name: "Time Vermelho" }]} points={10} />
            </ImmersiveBlock>
            <ImmersiveSheet className="gap-6">
              <ListGroup title="Artilharia">
                <RankingRow position={1} name="Guga" initials="GU" meta="4 jogos · 3 vitórias · 1 de pênalti" value={5} unit="gols" />
                <RankingRow position={2} name="Rafa" initials="RA" meta="4 jogos · 2 vitórias" value={3} unit="gols" self />
                <RankingRow position={2} name="Maximiliano Albuquerque dos Santos" initials="MS" meta="4 jogos · 2 vitórias" value={3} unit="gols" />
              </ListGroup>
              <ListGroup title="Pênaltis">
                <RankingRow name="Guga" initials="GU" meta="2 cobrados · 1 convertido" />
                <RankingRow name="Marcão" initials="MA" meta="1 defendido" />
              </ListGroup>
              <ListGroup title="Campeões">
                <ListRow height="auto" start={<PlayerAvatar initials="GU" champion />} title="Guga" />
                <ListRow height="auto" start={<PlayerAvatar initials="TE" tone="light" champion />} title="Teteu" meta="Você" self />
              </ListGroup>
            </ImmersiveSheet>
          </Phone>
          <Phone className="bg-surface">
            <ImmersiveBlock pattern="rhythm">
              <ImmersiveHeader title="Sessão de terça" subtitle="10/11 · Arena Vila Madalena" onBack={() => {}} />
              <ChampionHero
                aria-label="Cocampeões: Vinho e Branco"
                champions={[
                  { id: "wine", hex: "#5B1A2E", name: "Time Vinho" },
                  { id: "white", hex: "#FFFFFF", name: "Time Branco" },
                ]}
                points={12}
              />
            </ImmersiveBlock>
            <ImmersiveSheet>
              <StandingsTable label="Classificação da noite com cocampeões" teams={CO_CHAMPIONS} />
            </ImmersiveSheet>
          </Phone>
        </Demo>
      </Block>

      <Block title="Foto sem corte" note={<>A <Code>PhotoFrame</Code> em 4:3 mostra a foto inteira, também a em pé. Sem foto, ou com uma que não abre, entra o que a tela mandar; quem pode trocar lê que ela não abriu. Em <Code>preview</Code> do envio de imagem, ela ocupa a largura toda, acima do botão.</>}>
        <Demo>
          <PhotoFrame source={samplePhoto(1600, 1200)} alt="Foto do campeão: Time Vermelho, 10/11" />
          <PhotoFrame source={samplePhoto(900, 1400)} alt="Foto do campeão: Time Vermelho, 3/11" />
          <UnopenedPhoto isRetrying={false} retry={() => {}} />
          <UnopenedPhoto isRetrying retry={() => {}} />
          <div className="flex flex-col gap-6 rounded-xl bg-surface p-4">
            <PhotoUpload currentUrl={null} error="Só imagem, até 5 MB." />
            <PhotoUpload currentUrl={samplePhoto(1600, 1200)} />
          </div>
        </Demo>
      </Block>

      <Block title="Campeão na galeria" note="Uma sessão por cartão: a foto em 4:3 ou, sem ela, o colete grande; a data com o time, quantos ganharam e quem jogou por ele. Cocampeões dividem o cartão. Sem cor viva: a foto já é o destaque.">
        <Demo>
          <ChampionCard date="10/11" teams={[HALL_RED]} photo={samplePhoto(1600, 1200)} />
          <ChampionCard date="3/11" teams={[HALL_RED]} photo={null} />
          <ChampionCard date="27/10" teams={[HALL_RED, HALL_WHITE]} photo={null} />
        </Demo>
      </Block>

      <Block title="Variação de ELO" note="A seta e o sinal dizem se subiu ou desceu, sem cor. A linha de quem lê leva o roxo 6%.">
        <Demo>
          <ListGroup title="Variação de ELO">
            <EloChangeRow name="Guga" initials="GU" before={1273} after={1287} delta={14} self />
            <EloChangeRow name="Rafa" initials="RA" before={1204} after={1196} delta={-8} />
            <EloChangeRow name="Teteu" initials="TE" before={1200} after={1200} delta={0} />
          </ListGroup>
        </Demo>
      </Block>

      <Block title="Partidas da sessão" note="O empate diz quem ficou. A partida ao vivo leva roxo 6% e o ponto vermelho; a que ainda não tem times fica a definir. Com endereço, a linha inteira abre a partida, e a seta fica na margem para não tirar largura dos nomes.">
        <Demo>
          <ListGroup title="Partidas">
            <MatchRow number={1} href="#" match={{ home: { color: "red", name: "Vermelho" }, away: { color: "black", name: "Preto" }, homeGoals: 2, awayGoals: 1 }} />
            <MatchRow number={2} match={{ home: { color: "red", name: "Vermelho" }, away: { color: "yellow", name: "Amarelo" }, homeGoals: 1, awayGoals: 1, note: "Empate · Amarelo ficou" }} />
            <MatchRow number={3} match={{ home: { color: "yellow", name: "Amarelo" }, away: { hex: "#0FA3A3", name: "Verde-água florescente" }, homeGoals: 0, awayGoals: 1, live: true }} />
            <MatchRow number={4} />
          </ListGroup>
        </Demo>
      </Block>

      <Block title="Próxima partida" note="Os dois coletes na cor real e a regra em uma linha. A ação é uma só, em texto; nome comprido quebra e não empurra o ×.">
        <Demo>
          <MatchupCard
            home={{ color: "red", name: "Vermelho" }}
            away={{ color: "black", name: "Preto" }}
            rule="Amarelo completou 2 seguidas e sai."
            action={<Button variant="ghost">Trocar times</Button>}
          />
          <MatchupCard home={{ color: "white", name: "Branco" }} away={{ hex: "#0FA3A3", name: "Verde-água florescente" }} />
        </Demo>
      </Block>

      <Block title="Marcar jogadores" note="Vários de uma lista, como quem sai no rodízio. A linha inteira marca; a marcada fica em roxo 6%.">
        <Demo>
          <PlayersToMark />
        </Demo>
      </Block>

      <Block title="Estatística e gráficos" note="Chart.js só em roxo: linha de 2,5 px com área de 18% a 0, último ponto destacado, tier em tracejado, sem legenda com uma série. As cores vêm dos tokens e acompanham o tema.">
        <Demo>
          <div className="flex flex-col gap-4 rounded-xl bg-surface p-4">
            <StatGroup>
              <Stat value="31" label="pts" />
              <Stat value="57%" label="aproveit." />
              <Stat value="12" label="gols" />
              <Stat value="7" label="assist." />
            </StatGroup>
            <LineChart
              labels={ELO_LABELS}
              values={ELO_VALUES}
              min={1180}
              max={1300}
              step={40}
              references={[{ value: 1250, label: "Ouro" }]}
              accessibleLabel="Evolução do ELO nas últimas 10 sessões, de 1198 a 1287"
            />
            <BarChart
              labels={["06/10", "13/10", "20/10", "27/10", "03/11"]}
              series={[{ label: "Gols", values: [2, 0, 3, 1, 2] }]}
              height={140}
              accessibleLabel="Gols por sessão nas últimas 5 sessões: 2, 0, 3, 1 e 2"
            />
          </div>
        </Demo>
      </Block>

      <Block title="Login" note="Fundo de tela cheia com o impulso a 6% e o convite em branco 8%. É o único lugar com campo translúcido.">
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Login />
          <LoginCode />
        </div>
      </Block>

      <Block title="Login: estados" note="Enviando mantém o nome do botão e trava o toque. O erro usa sempre a tinta do tema escuro, porque o fundo do login não muda com o tema.">
        <div className="max-w-[390px]">
          <LoginStates />
        </div>
      </Block>
    </Section>
  )
}

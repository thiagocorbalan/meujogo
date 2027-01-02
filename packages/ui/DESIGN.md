# Meu Jogo — Design System

App brasileiro que organiza a pelada semanal: presença, sorteio equilibrado por ELO, partida ao vivo e ranking com cartas por tier. Premium e profissional na forma, voz de amigo organizado. Mobile first: a pelada é organizada no celular; o desktop é o painel do organizador.

Referência completa: os componentes deste pacote (`src/components/ui/` e `src/components/mj/`), a vitrine em `apps/styleguide` e `doc/meujogo/marca/` (identidade-visual, sistema-de-identidade, design-tokens, styleguide). Telas validadas: `~/Documents/Clientes/MeuJogo/marca/telas/v3/`.

## The one rule: purple leads, the screen stays clean

Every app screen is about 80% neutral (white surfaces on a near-white page), 15–20% purple `#2E0B57`, and at most 5% vivid color. Purple marks what matters: the single hero block, the primary action, the selected tab, chip or date, the active nav item, section titles and links. Vivid colors (gold, cyan, pink, green) are rare signals with one fixed job each, never decoration, never large backgrounds. Content (player photos, group crests, vest colors) is where color variety comes from, not the UI.

Budget per screen (the live red badge counts as one): at most 2 distinct vivid colors, at most 1 per block, always as a small solid (dot, chip, icon, ring, one number) or ink-colored text. Celebration and share images (emblems, champion story, WhatsApp card) are the only places where gold or pink may go full-bleed; they are images, not app UI.

## Brand

- Name: Meu Jogo (never "MatchSoccer").
- Logo: a full-color shield, taller than wide (0.88:1), with the player, the ball and "MEU JOGO" at the bottom. There is one version, always through `BrandMark`. The image files are provisional until the vector arrives; never type the name in a font, never redraw the shield.
- Its own colors: the same shield on white, on dark and on the purple hero. Never recolor or fade it. The white outline is part of the drawing; never add another outline, a shadow or a gradient.
- Where it goes: 160 px tall on the Login; 48 px in the 56 px top bar of the five tabs; 80 px on empty screens. In generated mockups the logo is a placeholder: an empty rectangle labeled "LOGO MEU JOGO" (0.88:1), nothing drawn inside.
- Clear space: the ball's diameter on all sides, which the 4 px left in the top bar already gives. Minimum height: 48 px. Only the tab icon goes below that.

## Colors

### Purple and its tints (the lead)
- Purple `#2E0B57`: hero block, primary button, selected tab/chip/date, active nav icon and label, section titles, links, avatar initials background.
- Hover/pressed purple `#4A1E85`.
- Purple tints over white are allowed and preferred to new hues: 6% `#F4F1F7` for the "me" row, selected row and hover; 10% `#EAE6EF` for unselected chips, secondary buttons and progress tracks; inside the purple hero, white at 12% for inner tiles and pills.

### Neutrals (purple-biased; light / dark)
- Background `#F6F4F8` / `#14101A` · Surface `#FFFFFF` / `#1F1829` · Surface 2 `#F3F1F5` / `#2A2136` · Line `#D9D3E0` / `#342A40` · Foreground `#1C1426` / `#EFEAF4` · Foreground 2 `#4A3F57` / `#C9BFD4` · Muted `#6B6076` / `#A79CB3`.

### Vivid signals (one job each)
- Gold `#FFD700` (ink on white `#7A5C00`): first place, victory, champion of the night, the gold tier. A crown icon, a 1st-place dot, a gold ring on the champion's avatar, the title card. Never on navigation, menus, generic buttons or alerts.
- Cyan `#22D3EE` (ink `#0E7490`): the focus ring only. ELO and statistics are purple or neutral, not cyan.
- Live red `#DC2233`: the "Ao vivo" badge only — a solid red pill, white text Manrope 700 12, a white dot that pulses. It is the one place this red exists, plus an 8 px dot marking the live row in a fixtures list; it is not the error color.
- Pink `#FF3D8A` (ink `#C4175F`): error and destructive only. Never for someone who is not going or did not show up, and never celebration inside the app.
- Green `#18DC60` (ink `#0B7A36`): success and confirmed attendance only, as an icon or a small dot. Never a fill bigger than a chip.
- Status chips, alerts and toasts sit on a neutral surface with an ink-colored icon and text; the vivid color only in the icon or dot. Never distinguish two states by color alone: the state is always written.

### Vest colors (content, not UI)
- Teams are named by their vest (Time Amarelo, Time Vermelho, Time Preto). Show the vest as the MDI `tshirt-crew` icon (16–20 px in lists and tables, 48–56 px in the score) next to the name, in the real vest color (amarelo `#F2C200`, vermelho `#D93636`, preto `#1C1426`, azul `#2F6FD6`, branco white with a line ring). The vest yellow is never a fill and is never confused with the brand gold; filled gold stays for the champion only.

### Card tiers (only on the player card and profile, not on every list row)
- Bronze `#C8803C` · Silver `#C9C5D1` · Gold `#FFD700` · Diamond `#22D3EE`; the tier name is always written.

## Typography

- Lexend for titles, Manrope for text and labels, Rajdhani for every number. No other family. At most two weights per family on a screen.
- Mobile scale (px): hero score Rajdhani 700 56 (live match 64) · hero key number Rajdhani 700 48 · clock/time in the hero Rajdhani 600 20 · stat number Rajdhani 700 28 · screen title Lexend 600 22 · section title Lexend 600 16 purple · card/row title Manrope 700 15–16 · body Manrope 400 16 · meta Manrope 500 14 muted · label/chip Manrope 600 12 · nav label Manrope 600 11 · table numbers Rajdhani 600 16 tabular, right-aligned.
- Sentence case everywhere. No uppercase titles, no tracked eyebrows, no 80 px poster type. The contrast between one big number and everything else at 16 px or below is what makes the screen clean.

## Spacing, radius, elevation

- Spacing base 4 px. Page gutter 16. 24 between sections, 12 between cards. Card padding 16, hero padding 20–24. List rows 56 px (64 with an avatar). Touch target 44 × 44.
- Radius: chips, tabs and buttons full (pill); inputs and nested blocks 12; cards 16; hero and bottom sheets 20; dialog 20.
- Elevation by tone only: white surface on the `#F6F4F8` page. No shadows except the dialog and a sticky bottom CTA. No glow, no glass, no blur, with two exceptions: the login's translucent fields and the backdrop of a dialog or sheet (see Components).
- Login: full-screen dark purple gradient (`#1A0633` to `#2E0B57`) with a soft radial glow at the top and the impulso pattern at about 6%; the logo; an invite card in white 8%; "Entrar com Google" as a white pill; e-mail field as a white 8% pill with white text; "Receber código" as a white-outline pill (1.5 px white 70%, white text), secondary to the Google pill. Lavender `#C9B6EE` is the action color inside the dark snackbar.

## Layout patterns

- **One hero per screen.** A purple block (radius 20, padding 20–24) that holds the screen's single key number: the score, the next game time, the attendance count, the player's ELO. Its fill is the hero gradient `linear-gradient(135deg, #2E0B57 0%, #5B2A9E 100%)` with one brand pattern (`marca/padroes/`: impulso on the live score, the next game and attendance; ritmo on the session table) at 8–12% opacity bleeding from one corner. White text; at most one gold value in it (only if it is a first place or victory). At most one CTA inside it: a full-width white pill with purple text. The one exception is an answer pair ("Vou jogar" / "Não vou"): the white pill plus a white-outline pill side by side, 1:2 wide, and, when the player can say it, "Estou lesionado" under the pair: the same white-outline pill, as wide as the pair, with its icon. "Vou jogar" stays the only white pill. The gradient and the pattern live only in heroes and the login background, never on buttons, cards, the page or text. No giant faded icons, no blurred discs.
- **Lists are rows, not cards.** Homogeneous sets (attendance, standings, fixtures, match events, players) are plain rows inside one white container (radius 16), separated by inset hairlines in the line color. Never one card per row, never colored stripes on rows.
- **Cards** only for one discrete object you act on: the next game, a player summary, the title card.
- **Selection** is a filled purple pill; unselected chips are white or purple 10% with purple text. Date strips and segmented tabs follow the same rule. The exception is `OptionCard`, a large option with an icon and a description: the selected one has a purple border and a purple radio dot, with no fill.
- **Headers — three types, nothing else:**
  - *Root* (the five tabs): row 1, 56 px white — the same on every tab: on the left the 48 px logo (not a button), a hairline divider and the group switcher (group crest 24 px + group name Manrope 600 14 purple, cut with an ellipsis + chevron-down), on the right the bell (outline, with a purple count badge in Rajdhani) and the 32 px avatar. The row has a fixed height, so its pictures and gaps are in px and only the name grows with the font of the browser; at 240 px wide or less (a phone at 200% zoom) the divider and the crest leave and the gutter is 8 px, to keep the name readable. Row 2: the large title Lexend 600 26 with a Manrope 14 muted meta line. On scroll the large title collapses and row 1 gains a hairline.
  - *Detail* (pushed screens): 56 px white — a 40 px round back button on `#EAE6EF` with a purple arrow, the title centered in Lexend 600 17 with an optional Manrope 12 muted subtitle, and one 40 px round action on the right (share or kebab). No logo.
  - *Immersive* (live match and the result of a closed session): the header sits inside a full-width purple block (hero gradient + pattern) that runs edge to edge from the status bar down to the content; back and kebab are 40 px circles in white 14% with white icons, the title is white and centered with a white 70% subtitle. The result of a closed session is the only one with two actions on the right, share and, for owner and admin, the kebab, 8 px apart; the title then centers in the room that is left. The content below is a white sheet with 24 px top corners overlapping the purple by 24 px.
- **Bottom nav**: white, docked, hairline on top, 4–5 items (Início, Jogo, Ranking, Grupo, Perfil). Active item: filled MDI icon in purple with a purple 10% pill behind it and the label in purple; inactive: outline icon and label in muted. No gold.
- **Buttons**: primary purple pill 48 px, Manrope 700 16, white text, no shadow; secondary purple 10% pill with purple text; ghost and link in purple. Only one primary button per screen. Destructive is a pink-ink text button, confirmed in a dialog. Taking away an optional value that only counts once the form is saved (the emblem, the color) is a small ghost pill in the same field, next to the button that picks another one (the emblem) or below the input (the color), with no dialog, shown only while there is something to take away.
- **Inputs**: surface 2 fill, no border, radius 12, 52 px, leading icon in muted, label above in Manrope 600 14, which ends in "(opcional)" when a field may be mistaken for a required one; focus = 2 px cyan ring; error = pink-ink message below with an icon. On the dark login background the error message uses pink `#FF3D8A` (the dark-theme `error-ink`), because the ink `#C4175F` fails AA there (3.25:1 on `#1A0633`). The 6-digit e-mail code is six 48 × 56 filled boxes in Rajdhani 24.
- **Stats**: rows with a centered label, the two values at the edges in Rajdhani and two thin bars (purple and purple 30%); or a 2-column tile grid on white with Rajdhani 28 numbers. Bars are purple, never multicolor.

## Iconography

- Material Design Icons (Pictogrammers), one icon per function, in currentColor. The map function → MDI name is in `marca/icones/map.json`. Filled for active/selected, outline for inactive.
- Sizes 16, 20 (buttons), 24 (nav). Never draw custom icons or mix another library. Yellow and red card glyphs are the only icons that keep their real color.

## Components (shadcn/ui, Base UI, Tailwind 4)

- Badge: neutral surface-2 chip, 24 px, Manrope 600 12, sentence case, with an optional 8 px status dot (green confirmed, neutral `muted-foreground` for not going or no-show, pink only for errors; pending, queue, injured and goalkeeper have no vivid color, just an icon and text). The "Ao vivo" badge is the exception: a solid live-red pill with white text and a white dot (see Colors).
- Disclosure (`Disclosure`): secondary content closed behind its title, at the end of a screen about something else (the settings of a game that is over). Title in Manrope 500 14 muted with the expand arrow, the whole row opens it, 44 px tall, no container of its own. Use it for what few people look for; never for an action, an error, something the person has to read to go on, or the main content, and never one inside another.
- Ranking table: plain rows, header Manrope 600 12 muted on white, position in Rajdhani 600, numbers right-aligned, the user's row on purple 6%, the 1st place with a small gold crown or dot, nothing else colored.
- Result of a closed session (`ChampionHero`, inside the immersive block): a gold crown with "Campeão", the vest at 52 px in its 72 px circle, the team in Lexend 600 24 and the points in gold, the only gold number of the screen. Co-champions stand side by side with the names at 16 and the points in white. Below, the players of each list are plain rows (`RankingRow`): position and small gold crown for the 1st place, avatar, name, the details in the meta line and the number in Rajdhani 700 24 at the right; the champions have the gold ring on the avatar.
- Photo of the champion (`PhotoFrame`): 4:3, radius 16, the whole photo over purple 6%; only in the gallery it fills the frame. One that does not open is the same as none, except for owner and admin, who read "A foto não abriu." with "Tentar de novo" (`UnopenedPhoto`); it is also tried again when the connection is back or the screen is read again. Gallery of champions (`ChampionCard`): one card per session, with the photo or the big vest, the small vest and the date with the team in Lexend 600 16, how many won, the avatars of 32 px and the names. It has no purple hero and no live color, because the photo is the highlight.
- Tabs: segmented pills or a 2 px purple underline under the active tab label.
- Dialog and bottom sheet: surface, radius 20, the only strong shadow. What is behind is blurred by a fixed 6 px under a `#1C1426` veil at 45%, one style for all (`modal-backdrop`); only the opacity animates (fast, 150 ms). A dialog over a sheet blurs the sheet too, with a second veil at 20%. Without `backdrop-filter`, or with `prefers-reduced-transparency: reduce`, there is no blur and the veils go to 75% and 40%. Menu, select, tooltip and toast are not modal: no backdrop. The buttons of an open dialog never move: one whose text can come late is held by the bottom and grows upwards.
- Toast and alert: surface with an ink icon and text; never a vivid background.
- Avatar: 32, 40, 56 px; photo, else initials in Lexend 600 white on purple (in mockups, a neutral `#D9D3E0` (line token) circle with purple initials stands for a photo); gold ring only for the champion of the night.
- Group crest (`GroupCrest`): a rounded square of 24, 40, 56 or 80 px with the emblem, on white when it has transparency; without one, or when it does not open, the initials in Lexend 600 over the accent color of the group, in white or `#1C1426`, whichever contrasts more; without a color, the app purple. The accent color lives only in the crest, in the identity preview and as a small swatch where it is picked or read (Identidade), never on a button, tab, link or background.
- Empty state: the logo at 80 px, Lexend title, short text, one action.
- Score: the full-width immersive block with the impulso pattern; each team is a vest icon (MDI `tshirt-crew`, 48–56 px) in the vest color on a white 12% circle, or on a solid white one when the color would vanish on the purple (black, navy, purple), and never with an outline here; name 14 below; score Rajdhani 64 in white (48 with two digits; 56 and 40 on screens narrower than 380 px), in a column as wide as "99 × 99", so that no score changes how the names wrap nor the height; the running clock in a solid white pill with purple Rajdhani 32 right under the score (the most visible thing after the score), a 36 px white pause/play button attached to it, and a thin white progress track; paused state reads "Pausado" and the track stops; the red "Ao vivo" badge at the top of the hero; the scorers in 12 px under each team, one line per player with the minutes together ("Guga 2', 7'"), cut with an ellipsis. The list always takes the height of three lines, whatever the number of goals; with more than three players, "+N" ends the third line and a tap on the list opens the Linha do tempo. Events live in their own tab (Linha do tempo) as plain rows: minute in Rajdhani, a small purple icon, player name.
- Live match, operator view (admin/moderator): tabs Marcar · Linha do tempo · Tabela. "Marcar" shows one panel per team (vest icon + name), the goalkeeper of that side first with the meta "goleiro" under the name, then the field players as 48 px tap rows (avatar + name); a tap is a goal for that player (a goalkeeper's goal counts for the team on that side). Below, secondary pills "Gol contra", "Pênalti" and "Desfazer último", and a pink-ink text action "Encerrar partida". After each goal a dark snackbar (`#1C1426`, white text, radius 12) says "Gol de Dudu registrado" with a lavender "Desfazer" action for about 5 s. When the group records assists, the goal also opens a bottom sheet, "Assistência de?", the same one of "Completar assistência" in the timeline: the teammates on the field, "Sem assistência" and a 4 px purple rail that empties in 5 s, when the sheet goes away by itself. Closing it in any way means no assist. The snackbar stays under the sheet and its time starts over when the sheet closes. No bottom nav.
- Rules editor (`RulesEditor`): one toolbar row with ten icon buttons, 44 px tall, that share the width and never wrap or scroll, also at 360 px. A format that is on is a filled purple block; "Recuar item" and "Avançar item" are actions, never filled, and fade when the item has nowhere to go. In a list, Tab and Shift+Tab move the item; Esc and then Tab leaves the text, and a muted line under the field says so (only for screen readers on touch). Lists inside lists indent by level, with a disc, a circle and a square as markers.
- Charts (Chart.js): purple line `#2E0B57` 2.5 px with an area fill fading from purple 18% to 0, the last point emphasized (6 px, white ring), a faint `#EEEAF2` grid, axis text Manrope 12 muted, numbers Rajdhani; series beyond the first use purple 45% and purple 15%; dashed hairlines for reference levels (tiers). Gold only for a record or first-place marker. No legend when one series; no multicolor charts.

## Patterns and emblems

- The four graphic patterns in `marca/padroes/` appear in full color only in share, story, cover and celebration images. Inside app screens they appear only as the white ~10% texture of a hero or of the login background (see Layout patterns).
- Eight titles become holographic emblems. The title card shows the player's photo in a round purple frame with the number on top and the icon as a seal. In the app the plate is an image and what goes on it is real text, in CSS: the title cards (`TitleCard`, 160 to 240 px wide) in the carousel of the result of a session (`CardCarousel`) and once on the Dashboard, and the emblem without a face (`Emblem`) for the champion of the season and in the profile's Hall of Fame. Never show in a screen the brand files that have a number drawn on them. In mockups they are 4:5 placeholders labeled "EMBLEMA".

## Notes for new screens

- Use the exact hex values above. The purple tints listed are allowed; do not invent other hues.
- Brand images come from `@meujogo/brand` (the `BrandMark` component for the logo, `BrandPattern` for patterns). Player photos fall back to initials, group crests to initials. Never draw a logo, mascot or silhouette.
- Copy in Brazilian Portuguese with real-sounding names and messy numbers. Mobile screens 390 px wide.

## Motion

- Durations: fast 150 ms, normal 250 ms, slow 400 ms (score, draw reveal, ELO). Curves: out `cubic-bezier(0,0,.2,1)`, in `cubic-bezier(.4,0,1,1)`, in-out `cubic-bezier(.4,0,.2,1)`. No bounce. Buttons sink 1 px. The "AO VIVO" dot pulses; nothing else loops.

## Do and don't

- Do give each screen one purple hero and leave the rest white.
- Do mark selection with a filled purple pill and the active nav with purple.
- Do keep lists as rows with hairlines in one white container.
- Do let crests, photos and vest colors bring the color variety.
- Don't put gold on navigation, menus or buttons; don't use cyan for data; don't use pink for celebration in the app.
- Don't use colored stripes on cards, colored chips per state, vivid hero blocks, glass, blur outside the backdrop of a dialog or sheet, blur discs, giant faded icons, or shadows for hierarchy; gradients and patterns only inside the purple heroes and the login background.
- Don't use uppercase titles, tracked eyebrows or poster-size type.
- Don't redraw the shield, take the player or the ball out of it, or type the name.

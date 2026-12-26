# Project memory

## Product intent & audience

- Next.js 16 + Tailwind 4 app (AccioJob round-2 submission): a chat-based food-ordering assistant with an MCP agent, policy/safety engine, cart, order history, and live order tracking.
- Audience: submission evaluators; UI polish and perceived quality directly affect project value.
- Auth flow exists with a "Try instant demo" entry point on the sign-in modal; credentials are stored server-side/secured.

## Brand personality & voice

- Warm, friendly, trustworthy assistant persona; reassurance messaging around server-side safety checks.
- Confident and modern, not playful-cluttered.

## Visual design & UX direction

- Design system: deep ink (dark) surfaces, flame red primary, leaf green success, amber accent, sand neutrals; geometric font Sora; reusable card/shadow/animation utilities.
- Chat: dark hero empty-state card with glowing accents and trust badges; staggered quick-prompt tiles with hover glow; fade-in message bubbles; bouncing-dots typing indicator; tool-trace cards with running shimmer → checkmark when done.
- Composer: floating pill (mic + input + audio toggle + send); mic pulses with expanding ring while listening; input focus glow.
- Live panel: dark sidebar with cart, orders, MCP trace card; tracker with connected progress line through stages; pressable buttons.
- Auth and MCP-connect modals restyled to match: animated entrances, glowing focus rings.
- Sticky glass header over the conversation.
- Prefer consistent token-based styling over scattered hex values.

## Decisions, constraints & rationale

- Full visual/interaction redesign with zero changes to agent behavior, ordering flow, or safety logic.
- Installed `lucide-react` for icons.
- Codebase had pre-existing typecheck failures from missing generated Prisma/data client; fixed via regeneration — build and typecheck pass.
- Single large client component holds chat panel + sidebar; modals and tracker are separate components.
- Preview/environment: the preview server runs plain `next dev` directly, ignoring the project's dev script and its flags — fixes must work with Turbopack defaults, not the dev script.
- Turbopack initially crashed: native Turbopack/SWC bindings were missing on this Linux environment, causing a fallback mode Turbopack rejects. Fixed by installing the platform-specific binding and registering it as an optional dependency (npm auto-skips it on Mac/Windows), then restoring the original Turbopack config and dev script. Production build verified.
- Earlier workaround (switching dev script to Webpack + standard PostCSS Tailwind setup) was reverted in favor of the binding fix; Turbopack-specific Tailwind config is back in place.

## Open questions & assumptions

- Backend/agent logic untouched; not yet validated end-to-end after the UI rewrite (only typecheck + build).
- Assumed bundled docs reflect correct font/metadata conventions for this Next.js version.
- Whether evaluators require any specific branding or demo data is unknown.
- Confirm the preview now renders under Turbopack; first load may be slow while it compiles.
- Verify Tailwind styles load correctly with the restored Turbopack config after the preview comes up.
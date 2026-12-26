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
- Turbopack does not work in this environment; dev script switched to Webpack. Tailwind config was Turbopack-specific, so it was moved to the standard PostCSS setup for compatibility. Production build passes with Webpack.

## Open questions & assumptions

- Backend/agent logic untouched; not yet validated end-to-end after the UI rewrite (only typecheck + build).
- Assumed bundled docs reflect correct font/metadata conventions for this Next.js version.
- Whether evaluators require any specific branding or demo data is unknown.
- Verify all styles load correctly under the Webpack + PostCSS Tailwind setup after the preview comes up.
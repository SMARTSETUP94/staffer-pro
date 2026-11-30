- Screen posts use independent opaque, hashed, revocable sessions rather than bureau Auth identities; legacy bureau RPC permissions must never authenticate screen cookies.
- Screen privileged access is confined to fixed service-only RPCs that validate session, trade and displayed target in each transaction; never select bureau, quote or contact tables directly for a screen.
- Screen files are served through a cookie-verified proxy, and private Realtime doorbells are relayed through per-request SSE clients; never send storage paths or privileged tokens to browsers.
- Keep the pure gateway transport-injectable for disposable PostgreSQL/HTTP integration tests; no fixture or bypass may enter production handlers.
- Screen people planning reads only fabrication_ecran_planning_couleurs (service-only, session-checked): atelier assignations of non-archived affairs regardless of signature or object display, one row per person/day/affair, colour by affair-number rank in the displayed window; fabrication_ecran_planning (0164) stays unused. Strict minimal DTOs, 30-second fallback polling (workshop assignations have no realtime doorbell yet), no HR table read in the gateway.
- Screen people planning renders one cell per person and day from pure helpers in ecran-planning-grille.ts (daily affair blocks, sort, measured column pagination, legend from displayed blocks only); trade filter, pause and entrance mode (?vue=atelier) are presentation-only and never alter the authorized reader.

- Bureau display rules (units, names, history and active work) use pure shared helpers; safe source quantities come only through a guarded bureau RPC, never material purchase units, so counters remain consistent without exposing costs.

- The screen chef badge (PLANNING_BADGE_CHEF_ACTIF) is on since the workshop chef is entered in Planning atelier; it reads est_chef_jour of the first displayed day only and is never inferred; affair ids never reach screens, only a server-derived colour index.
- A screen leaves to pairing and drops cached data only on a confirmed revocation (42501 from the identity RPC, or missing cookie); network cuts and transient failures keep the last data, so wall screens stay readable offline without leaking after revocation.
- Screens self-reload on a new published build by comparing the page's /assets/ file signature (5 min and on reconnect), only when idle; the pairing cookie survives, so no build id or config change is needed.

- Workshop screens are told of atelier assignment changes by data-free statement triggers on assignations (existing private trade topics); the 30 s planning re-read stays as fallback because missed signals are not replayed.

- The bureau screen preview renders the same AtelierEcran (apercu prop, read-only, no pairing/SSE/version reload) in a bare 1920×1080 framed route; it reads through the single STABLE fabrication_ecran_apercu function under the signed-in user's own client (role-checked in SQL, cannot write), never through a screen session. Its five reads mirror the fabrication_ecran_* readers and a parity test compares them, so any screen reader change must be mirrored there.
- The pairing field is a plain text input no password manager recognises; only a well-formed ticket (ticketAppairage, code or pasted link) is ever sent, and the server refuses anything else with a generic error that never echoes the value.

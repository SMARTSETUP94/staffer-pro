- Screen posts use independent opaque, hashed, revocable sessions rather than bureau Auth identities; legacy bureau RPC permissions must never authenticate screen cookies.
- Screen privileged access is confined to fixed service-only RPCs that validate session, trade and displayed target in each transaction; never select bureau, quote or contact tables directly for a screen.
- Screen files are served through a cookie-verified proxy, and private Realtime doorbells are relayed through per-request SSE clients; never send storage paths or privileged tokens to browsers.
- Keep the pure gateway transport-injectable for disposable PostgreSQL/HTTP integration tests; no fixture or bypass may enter production handlers.
- Screen people planning uses a service-only session-checked RPC over atelier assignations and validated absences, with strict minimal DTOs and two-minute polling; it never reads HR tables directly in the gateway.
- Screen people planning renders one cell per person and day from pure helpers in ecran-planning-grille.ts (daily affair blocks, sort, measured column pagination, legend from displayed blocks only); trade filter, pause and entrance mode (?vue=atelier) are presentation-only and never alter the authorized reader.

- Bureau display rules (units, names, history and active work) use pure shared helpers; safe source quantities come only through a guarded bureau RPC, never material purchase units, so counters remain consistent without exposing costs.

- The screen chef badge stays behind PLANNING_BADGE_CHEF_ACTIF and optional strict DTO fields (couleur, chef) until a reliable workshop entry exists; affair ids never reach screens, only a server-derived colour index.

// Le banc pose ici sa doublure du client « administrateur » avant le premier appel.
export const supabaseAdmin = new Proxy(
  {},
  {
    get: (_c, cle) =>
      (globalThis as unknown as { __liensAdmin: Record<string | symbol, unknown> }).__liensAdmin[
        cle
      ],
  },
);

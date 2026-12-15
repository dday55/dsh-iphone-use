// The application's root context, across cordis releases.
//
// Cordis 4.0.0-rc.12 (DSH 0.2.2-rc.2 and later) removed the `ctx.root` property:
// the root context is keyed by `Symbol.for("cordis.root")` now, and reading the old
// property throws "cannot get property \"root\" without inject". Keep both paths so
// one build serves older and newer hosts.
const ROOT_SYMBOL = Symbol.for("cordis.root");

export function rootContext(ctx) {
  try {
    const legacy = ctx.root;
    if (legacy) return legacy;
  } catch {
    // Newer cordis: the property is gone on purpose.
  }
  return ctx[ROOT_SYMBOL] ?? ctx;
}

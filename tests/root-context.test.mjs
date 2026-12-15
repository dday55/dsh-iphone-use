// The application root across cordis versions.
import test from "node:test";
import assert from "node:assert/strict";
import { rootContext } from "../dsh/lib/root-context.js";

test("legacy cordis exposes ctx.root", () => {
  const root = { legacy: true };
  assert.equal(rootContext({ root }), root);
});

test("cordis 4 throws on ctx.root and is reached through the root symbol", () => {
  const root = { modern: true };
  const ctx = { get root() { throw new Error('cannot get property "root" without inject'); } };
  ctx[Symbol.for("cordis.root")] = root;
  assert.equal(rootContext(ctx), root);
});

test("a context without either path falls back to itself", () => {
  const ctx = {};
  assert.equal(rootContext(ctx), ctx);
});

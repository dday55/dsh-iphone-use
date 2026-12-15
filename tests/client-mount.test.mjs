// The browser half decides "already open" per Session.
//
// Desktop keeps inactive Browser tabs mounted, so a global "any preview frame
// exists" check treated another Session's hidden tab as this Session's and never
// placed one for the conversation on screen.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const source = readFileSync(fileURLToPath(new URL("../dsh/client.js", import.meta.url)), "utf8");

function frame(src, owner) {
  return {
    src: "",
    getAttribute(name) { return name === "src" ? src : null; },
    closest(selector) { return selector === "[data-sidebar-right-session]" ? owner : null; },
  };
}

function load(nodes) {
  let registered = null;
  const document = { querySelectorAll: () => nodes };
  const sandbox = {
    document,
    location: { href: "dsh-app://app/", origin: "dsh-app://app" },
    sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    fetch: async () => ({ ok: true, json: async () => ({ frame_seq: 0, used: false }) }),
    console,
    window: {
      __ModuleLoader__: { load(module) { registered = module; } },
      __DSH_BOOT__: { entries: [{ id: "dsh-iphone-use" }] },
    },
  };
  vm.runInNewContext(source, sandbox);
  assert.ok(registered, "client.js must register through __ModuleLoader__");
  const exports = registered.factory(() => ({}));
  return { exports, sandbox };
}

const owner = (sessionId) => ({ dataset: { sidebarRightSession: sessionId } });

test("a preview mounted in another Session does not count for this one", () => {
  const { exports } = load([frame("http://127.0.0.1:18760/", owner("session-A"))]);
  assert.equal(exports.__previewTabMounted("session-A"), true);
  assert.equal(exports.__previewTabMounted("session-B"), false);
});

test("without a Session id any preview frame counts", () => {
  const { exports } = load([frame("http://127.0.0.1:18760/", owner("session-A"))]);
  assert.equal(exports.__previewTabMounted(undefined), true);
});

test("a frame that cannot be attributed is treated as present", () => {
  const { exports } = load([frame("http://127.0.0.1:18760/", null)]);
  assert.equal(exports.__previewTabMounted("session-B"), true);
});

test("unrelated frames are ignored", () => {
  const { exports } = load([frame("https://example.com/", owner("session-A"))]);
  assert.equal(exports.__previewTabMounted("session-A"), false);
});

test("nothing mounted means the tab still has to be placed", () => {
  const { exports } = load([]);
  assert.equal(exports.__previewTabMounted("session-A"), false);
});

import type { createSessionCapability } from "@ui/lib/sessions/index.ts";
import { expect, it, vi } from "vitest";
import { installToasts } from "../../agents/state/testing/page-root";
import { createSkill, mountSkills } from "./testing/skills-page-fixture";

type Created = Awaited<ReturnType<ReturnType<typeof createSessionCapability>["createResult"]>>;

const skill = createSkill({ source: "openclaw-workspace", filePath: "/tmp/skill/SKILL.md" });
const methods = ["sessions.create", "chat.send"];

function mount(options: Partial<NonNullable<Parameters<typeof mountSkills>[2]>> = {}) {
  const answer = Promise.withResolvers<Created>();
  const createResult = vi.fn(() => answer.promise);
  const mounted = mountSkills({}, "settings", {
    methods,
    // SAFETY: only the rows of the list are read besides.
    sessions: { createResult, state: { result: null } } as unknown as NonNullable<
      typeof options.sessions
    >,
    ...options,
  });
  return { ...mounted, answer, createResult, fix: mounted.page.fixInChat };
}
// SAFETY: the page only reads the key of the new session.
const created = { key: "agent:main:repair" } as unknown as Created;

it("opens a new chat with the request, once", async () => {
  const { answer, createResult, fix, navigate } = mount();
  const run = fix.run(skill);
  expect(fix.opening()).toBe(true);
  await fix.run(skill);
  expect(createResult).toHaveBeenCalledExactlyOnceWith(
    { agentId: "main" },
    { reconciliation: "background" },
  );
  answer.resolve(created);
  await run;
  expect(fix.opening()).toBe(false);
  expect(navigate).toHaveBeenCalledOnce();
  const [route, target] = navigate.mock.calls[0]!;
  expect(route).toBe("chat");
  const search = new URLSearchParams(target?.search);
  expect(search.get("draft")).toContain("/tmp/skill/SKILL.md");
  expect(search.get("draft")).toContain("Repo Skill");
});

it("does not take the user away from where they went in between", async () => {
  const { answer, fix, navigate, visit } = mount();
  const run = fix.run(skill);
  visit("/settings/skills/other");
  answer.resolve(created);
  await run;
  expect(navigate).not.toHaveBeenCalled();
  expect(fix.opening()).toBe(false);
});

it("says why there is no new chat", async () => {
  const toasts = installToasts();
  const { answer, fix, navigate } = mount();
  const run = fix.run(skill);
  answer.reject(new Error("Synthetic session failure"));
  await run;
  expect(toasts()).toMatchObject([{ severity: "error", message: "Synthetic session failure" }]);
  expect(navigate).not.toHaveBeenCalled();
});

it.each([
  { reason: "a skill from ClawHub", source: "openclaw-managed" },
  { reason: "a gateway without new sessions", offered: ["chat.send"] },
  { reason: "a gateway without messages", offered: ["sessions.create"] },
  { reason: "a reader", scopes: ["operator.read"] },
])("is not offered for $reason", async ({ source, offered, scopes }) => {
  const { createResult, fix } = mount({ methods: offered ?? methods, scopes });
  const candidate = source ? { ...skill, source } : skill;
  expect(fix.available(candidate)).toBe(false);
  await fix.run(candidate);
  expect(createResult).not.toHaveBeenCalled();
});

import { TestBed } from "@angular/core/testing";
import { row } from "../session-data/testing/sidebar-fixture";
import { press, startSessionList } from "./testing/session-list-fixture";

const rows = () => [row("a", { updatedAt: 2_000 }), row("b", { updatedAt: 1_000 })];

async function startRename(
  patch: (params: unknown) => unknown = () => ({ ok: true, key: "agent:main:a", entry: row("a") }),
  options: Parameters<typeof startSessionList>[0] = {},
) {
  const harness = await startSessionList({
    rows,
    handlers: { "sessions.patch": patch },
    ...options,
  });
  const field = () => harness.find<HTMLInputElement>(".sidebar-recent-session__rename-input");
  harness
    .rowOf("a")!
    .querySelector(".sidebar-recent-session__title-row")!
    .dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  await harness.settle();
  const type = (value: string) => {
    field()!.value = value;
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return { ...harness, field, type };
}

it("starts with the title selected", async () => {
  const { field } = await startRename();
  expect(field()?.value).toBe("a");
  expect(document.activeElement).toBe(field());
  expect([field()!.selectionStart, field()!.selectionEnd]).toEqual([0, 1]);
  expect(field()?.getAttribute("aria-label")).toBeTruthy();
});

it("saves on Enter and waits for the answer", async () => {
  const answer = Promise.withResolvers<unknown>();
  const { field, link, settle, socket, type } = await startRename(() => answer.promise);
  type("New name");
  field()!.dispatchEvent(press("Enter"));
  await settle();
  expect(field()?.readOnly).toBe(true);
  expect(field()?.getAttribute("aria-busy")).toBe("true");
  await vi.waitFor(() =>
    expect(socket.calls("sessions.patch").map(({ params }) => params)).toEqual([
      expect.objectContaining({ key: "agent:main:a", label: "New name" }),
    ]),
  );
  answer.resolve({ ok: true, key: "agent:main:a", entry: row("a", { label: "New name" }) });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(field()).toBeNull();
  });
  expect(document.activeElement).toBe(link("a"));
});

it("keeps the text after a refusal", async () => {
  const { field, settle, sidebar, type } = await startRename(() => {
    throw new Error("Not today");
  });
  type("New name");
  field()!.dispatchEvent(press("Enter"));
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sidebar.owner.sessionData.sessionMutationError).toContain("Not today");
    expect(field()?.readOnly).toBe(false);
  });
  await settle();
  expect(field()?.value).toBe("New name");
});

it("cancels with Escape and does nothing without a change", async () => {
  const { field, settle, socket, type } = await startRename();
  type("Other");
  field()!.dispatchEvent(press("Escape"));
  await settle();
  expect(field()).toBeNull();
  expect(socket.calls("sessions.patch")).toEqual([]);
});

it("leaves the focus where the user took it", async () => {
  const { field, link, settle } = await startRename();
  link("b")!.focus();
  await settle();
  expect(field()).toBeNull();
  expect(document.activeElement).toBe(link("b"));
});

it("ignores Enter while an input method composes", async () => {
  const { field, settle, socket, type } = await startRename();
  type("New");
  field()!.dispatchEvent(press("Enter", { isComposing: true }));
  await settle();
  expect(field()).not.toBeNull();
  expect(socket.calls("sessions.patch")).toEqual([]);
});

it("does not start when the session may not be renamed", async () => {
  const { field } = await startRename(undefined, {
    auth: { role: "operator", scopes: ["operator.read"] },
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(field()).toBeNull();
  });
});

it("holds the order of the rows while a title is edited", async () => {
  const { context, field, shown, settle, type } = await startRename();
  type("zzz");
  context.sessions.patchRowLocal("agent:main:b", { updatedAt: 9_000 });
  await settle();
  expect(shown()["ungrouped"]).toEqual(["b"]);
  expect(field()?.closest("[data-session-key]")?.getAttribute("data-session-key")).toBe(
    "agent:main:a",
  );
});

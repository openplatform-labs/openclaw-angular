import { PRESENCE_ACTIVE_WINDOW_MS } from "@ui/lib/presence-users.ts";
import { startSidebar } from "./testing/sidebar-fixture";

it("asks for everyone the Gateway knows only while the list of people shows them", async () => {
  const { inputs, settle, sidebar, socket } = await startSidebar({
    handlers: {
      "users.list": () => ({
        profiles: [{ id: "p1", displayName: "Ada", role: "member", createdAt: 1, updatedAt: 1 }],
      }),
    },
  });
  const { owner, people } = sidebar;
  owner.people.set("presenceFilter", "all");
  await settle();
  expect(people.directory()).toBeUndefined();
  expect(socket.calls("users.list")).toEqual([]);

  inputs.update((value) => ({ ...value, navigationView: "online" }));
  await settle();
  await vi.waitFor(() => expect(people.directory()?.get("p1")?.displayName).toBe("Ada"));
  expect(socket.calls("users.list")).toHaveLength(1);

  owner.people.set("presenceFilter", "online");
  await settle();
  expect(people.directory()).toBeUndefined();
  owner.people.set("sortMode", "name");
  owner.people.resetView();
  expect(owner.people).toMatchObject({ sortMode: "presence", statusFilter: "all" });
});

it("renews the presence of the people on screen when their activity ends", async () => {
  const timeout = vi.spyOn(globalThis, "setTimeout");
  const { emit, inputs, settle, sidebar } = await startSidebar({});
  inputs.update((value) => ({ ...value, navigationView: "online" }));
  await settle();
  const refresh = vi.spyOn(sidebar.owner, "refreshPresencePresentation");
  const armed = () =>
    timeout.mock.calls.filter(
      ([, delay]) => delay !== undefined && delay > 118_000 && delay <= PRESENCE_ACTIVE_WINDOW_MS,
    );
  expect(armed()).toEqual([]);
  await emit("presence", {
    reset: true,
    version: 1,
    keys: ["other"],
    presence: [
      {
        ts: Date.now(),
        lastActivityAt: Date.now(),
        user: { id: "p1", name: "Ada", identity: { type: "profile", id: "p1" } },
      },
    ],
  });
  const [[ended] = []] = armed();
  if (typeof ended !== "function") {
    throw new Error("No timer waits for the end of the activity.");
  }
  ended();
  expect(refresh).toHaveBeenCalledOnce();
});

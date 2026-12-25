import { computed, signal } from "@angular/core";
import { bindSidebarProperties, type SidebarInputs } from "./sidebar-properties";

it("gives an element the sidebar properties with the defaults of ui/src", () => {
  const { host } = bindSidebarProperties(document.createElement("aside"), () => ({
    sessionKey: "agent:main:main",
    navigationView: undefined,
  }));
  expect(host.sessionKey).toBe("agent:main:main");
  expect(host).toMatchObject({
    navigationView: "sessions",
    navigationVisible: true,
    sidebarAgentsMode: "chip",
    connected: false,
  });
});

it("keeps a value that the owner set until the shell passes another one", () => {
  const inputs = signal<SidebarInputs>({ navigationView: "sessions", connected: false });
  const { host, read } = bindSidebarProperties(document.createElement("aside"), inputs);
  const view = computed(() => read("navigationView"));
  host.navigationView = "online";
  expect(view()).toBe("online");
  inputs.set({ navigationView: "sessions", connected: true });
  expect(view()).toBe("online");
  expect(host.connected).toBe(true);
  inputs.set({ navigationView: "customize", connected: true });
  expect(view()).toBe("customize");
});

it("reports every property to a reader that tracks all of them", () => {
  const inputs = signal<SidebarInputs>({});
  const { track } = bindSidebarProperties(document.createElement("aside"), inputs);
  let runs = 0;
  const reader = computed(() => {
    track();
    return ++runs;
  });
  reader();
  inputs.set({ pinnedAgentIds: ["work"] });
  expect(reader()).toBe(2);
  inputs.set({ pinnedAgentIds: inputs().pinnedAgentIds });
  expect(reader()).toBe(2);
});

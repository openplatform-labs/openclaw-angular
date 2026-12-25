import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { createSettingsTargetArrival } from "../../core/adapters/settings-target";
import { gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { overlaySettled, prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus } from "../../shared/model/testing/carbon-fields";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { CloudWorkersPage } from "./cloud-workers.page";
import {
  APP,
  build,
  BUILD_METHODS,
  createEnvironmentServer,
  localSnapshots,
} from "./state/testing/cloud-environments-fixture";
import {
  cloudConfig,
  machineProfile,
  PAGE_PATH,
  prepareServices,
} from "./state/testing/cloud-workers-fixture";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(delegateCarbonFocus);
beforeEach(() => i18n.setLocale("en"));

type Field = HTMLElement & { value: string; label: string; disabled: boolean };

const text = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

/** What is shown, with a space between elements. */
function words(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) {
    parts.push(walker.currentNode.textContent ?? "");
  }
  return parts.join(" ").replace(/\s+/gu, " ").trim();
}

async function openPage(
  server = createEnvironmentServer(),
  { methods = BUILD_METHODS, scopes = ["operator.admin"], url = PAGE_PATH } = {},
) {
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal({ pathname: url, search: "", hash: "" }),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
    ],
  });
  const hello = gatewayHello([...methods], scopes);
  const services = await prepareServices(server, { hello, url });
  const fixture = TestBed.createComponent(CloudWorkersPage);
  fixture.componentRef.setInput("routeId", "cloud-workers");
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  // The shell follows the setting in the address on every page of the settings.
  createSettingsTargetArrival(() => root, { injector: fixture.debugElement.injector });
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  TestBed.tick();
  const find = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = root) =>
    scope.querySelector<T>(selector);
  const get = <T extends Element = HTMLElement>(selector: string, scope?: ParentNode) => {
    const element = find<T>(selector, scope);
    if (!element) throw new Error(`Nothing matches ${selector}`);
    return element;
  };
  const settled = (assertion: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      assertion();
    }, 5_000);
  const button = (label: string, scope: ParentNode = root) => {
    const found = [
      ...scope.querySelectorAll<HTMLElement & { disabled: boolean }>("button, cds-button"),
    ].find((element) => (element.getAttribute("aria-label") ?? text(element)) === label);
    if (!found) throw new Error(`There is no button "${label}"`);
    return found;
  };
  const press = (element: HTMLElement) => {
    element.click();
    TestBed.tick();
  };
  const section = (heading: string) => {
    const found = [...root.querySelectorAll(".settings-section")].find(
      (element) => text(element.querySelector("h2"))?.replace(/ ?\d+$/u, "") === heading,
    );
    if (!found) throw new Error(`There is no section "${heading}"`);
    return found;
  };
  /** The row with this setting id. */
  const row = (setting: string) => get(`[id="${setting}"]`);
  const field = (setting: string) =>
    get<Field>("cds-text-input, cds-number-input, textarea", row(setting));
  const type = (element: Field, value: string) => {
    element.value = value;
    const event = element.localName === "cds-number-input" ? "cds-number-input" : "input";
    element.dispatchEvent(new CustomEvent(event, { bubbles: true, composed: true }));
    TestBed.tick();
  };
  return {
    ...services,
    server,
    root,
    fixture,
    route: () => route,
    find,
    get,
    settled,
    button,
    press,
    section,
    row,
    field,
    type,
    shows: (part: string) => settled(() => expect(text(root)).toContain(part)),
  };
}

const repositories = (page: { root: HTMLElement }) =>
  [...page.root.querySelectorAll(".cloud-environments__row")].map((element) => ({
    text: [...element.children].map((child) => text(child)),
    pressed: element.getAttribute("aria-pressed"),
  }));

describe("the page", () => {
  it("keeps the place of its contents while the first inventory is read", async () => {
    const server = createEnvironmentServer();
    const inventory = Promise.withResolvers<unknown>();
    server.answer("environments.list", () => inventory.promise);
    const page = await openPage(server);
    expect(text(page.get('[role="status"][aria-busy="true"]'))).toBe("Loading…");
    expect(page.find("app-settings-disclosure")).toBeNull();
    expect(page.route()?.status()).toEqual({ kind: "ready" });

    inventory.resolve({ environments: [] });
    await page.settled(() => expect(page.find('[aria-busy="true"]')).toBeNull());
    expect(page.get("details").getAttribute("open")).toBeNull();
    expect(page.row("cloudWorkersPage.advanced")).toBeInstanceOf(HTMLElement);
  });

  it("reads everything again when the shell asks", async () => {
    const page = await openPage();
    await page.shows(APP);
    await page.settled(() => expect(page.button("Rebuild").disabled).toBe(false));
    const count = (method: string) => page.server.calls(method).length;
    const before = [count("environments.list"), count("config.get")] as const;
    page.route()?.reload?.();
    await page.settled(() => {
      expect(count("environments.list")).toBeGreaterThan(before[0]);
      expect(count("config.get")).toBeGreaterThan(before[1]);
    });
  });

  it("links separately to the cloud worker docs and the Crabbox backend reference", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = { images: [], profiles: [], legacyLeases: [] };
    const page = await openPage(server);
    await page.shows("No cloud devices yet.");
    expect(page.get<HTMLAnchorElement>(".settings-empty cds-link").href).toBe(
      "https://docs.openclaw.ai/gateway/cloud-workers",
    );
    await page.settled(() => expect(page.button("Add profile").disabled).toBe(false));
    page.press(page.button("Add profile"));
    const link = page.get<HTMLAnchorElement>(
      "cds-link",
      page.row("cloudWorkersPage.profile.backend"),
    );
    expect(link.href).toBe("https://crabbox.sh/providers/index.html");
    expect(text(link)).toBe("View supported backends");
  });

  it.each([
    [["operator.read"], "You need admin access to manage cloud device profiles."],
    [["operator.admin"], "This connection doesn’t support changing cloud device settings."],
  ])("says to %j why nothing can be changed", async (scopes, note) => {
    const page = await openPage(undefined, { methods: ["environments.list"], scopes });
    await page.settled(() => expect(text(page.find('[role="note"]'))).toBe(note));
    expect(() => page.button("Add profile")).toThrow();
    if (scopes[0] === "operator.read") {
      expect(text(page.root)).toContain("Cloud devices aren’t available with your current access.");
    }
    expect(page.field("cloudWorkers.preparedPool.maxTotal").disabled).toBe(true);
  });
});

describe("repositories", () => {
  const OTHER = "github.com/acme/other";

  it("lists them with their state and shows the pressed one", async () => {
    const server = createEnvironmentServer({
      ...cloudConfig(
        { "linux-build": machineProfile() },
        { projectProfiles: { [OTHER]: "linux-build" } },
      ),
    });
    const page = await openPage(server);
    await page.settled(() => {
      expect(repositories(page)).toEqual([
        { text: [APP, "Ready · 1h ago"], pressed: "true" },
        { text: [OTHER, "Cold only"], pressed: "false" },
      ]);
    });
    expect(page.get(".cloud-environments__list").getAttribute("aria-label")).toBe("Repositories");
    expect(words(page.section("Snapshot"))).toBe(
      "Snapshot Ready 01234567 Built 1h ago Last used 1m ago",
    );
    expect(words(page.section("Cloud device"))).toContain("aws · standard · linux");

    page.press(page.get('.cloud-environments__row[aria-pressed="false"]'));
    expect(page.get(".cloud-environments__sheet").getAttribute("aria-label")).toBe(OTHER);
    expect(words(page.section("Snapshot"))).toBe("Snapshot Cold only");
  });

  it("shows the recorded setup with its slowest step and its failure", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({
      recipePreparationAtMs: 1,
      recipePreparation: {
        source: "script",
        note: "Runs once per snapshot.",
        phaseDurationsMs: { seedCheckout: 2_000, detectedInstall: 65_000 },
        failure: { reason: "The script stopped.", outputTail: "npm ERR!" },
      },
    });
    const page = await openPage(server);
    await page.shows("worktree-setup.sh");
    const setup = page.section("Setup");
    expect(page.get(".cloud-environments__source", setup).title).toBe("Runs once per snapshot.");
    expect([...setup.querySelectorAll("li")].map(words)).toEqual([
      "Check out seed 2s",
      "Install dependencies 1m",
    ]);
    expect(text(page.get(".cloud-environments__step--longest", setup))).toContain("Install");
    expect(text(page.get('[role="alert"]', setup))).toBe("The script stopped.npm ERR!");
  });

  it("names the devices that the gateway could not read", async () => {
    const server = createEnvironmentServer();
    server.world.environments = [{ id: "lost", type: "worker", status: "error" }];
    const page = await openPage(server);
    await page.settled(() => expect(text(page.find('[role="alert"]'))).toBe("lost"));
  });

  it("says that the chosen repository is no longer listed", async () => {
    const server = createEnvironmentServer();
    server.world.environments = [build("provisioning", { details: { project: { label: OTHER } } })];
    const page = await openPage(server);
    await page.shows(OTHER);
    page.press(page.get('.cloud-environments__row[aria-pressed="false"]'));
    server.world.environments = [];
    page.route()?.reload?.();
    await page.shows(`${OTHER} is no longer listed.`);
  });
});

describe("snapshots", () => {
  it("blocks Rebuild during a read without disabling the eligible button", async () => {
    const page = await openPage();
    const rebuild = () => page.button("Rebuild");
    await page.settled(() => {
      expect(rebuild().disabled).toBe(false);
      expect(rebuild().hasAttribute("aria-disabled")).toBe(false);
    });
    rebuild().focus();
    const read = Promise.withResolvers<unknown>();
    page.server.answer("environments.list", () => read.promise);
    page.route()?.reload?.();
    await page.settled(() => expect(rebuild().getAttribute("aria-disabled")).toBe("true"));
    expect(rebuild().disabled).toBe(false);
    expect(document.activeElement).toBe(rebuild());
    page.press(rebuild());
    expect(page.server.calls("environments.prepare")).toHaveLength(0);

    read.resolve({ environments: [] });
    await page.settled(() => expect(rebuild().hasAttribute("aria-disabled")).toBe(false));
    page.press(rebuild());
    await page.shows("Build started");
    expect(page.server.calls("environments.prepare")).toEqual([
      { profileId: "linux-build", projectPath: "/projects/app" },
    ]);
  });

  it("shows a refused build below the button, which stays where it was pressed", async () => {
    const page = await openPage();
    await page.settled(() => expect(page.button("Rebuild").disabled).toBe(false));
    page.server.answer("environments.prepare", () => {
      throw new Error("No room left");
    });
    page.press(page.button("Rebuild"));
    await page.shows("No room left");
    const header = page.get(".cloud-environments__sheet > header");
    expect(text(page.get('[role="alert"]'))).toBe("No room left");
    expect(header.nextElementSibling?.contains(page.get('[role="alert"]'))).toBe(true);
    expect(header.contains(page.button("Rebuild"))).toBe(true);
  });

  it("explains why a repository of another computer cannot be rebuilt", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({ projectRoot: undefined });
    const page = await openPage(server);
    await page.shows(APP);
    await page.settled(() => {
      const reason =
        "You can only rebuild a snapshot for a repository on the computer running OpenClaw.";
      expect(page.button("Rebuild").parentElement?.title).toBe(reason);
      expect(text(page.button("Rebuild").parentElement)).toContain(reason);
    });
  });

  it("offers the actions of a snapshot in a menu and runs one", async () => {
    const page = await openPage();
    await page.settled(() =>
      expect(page.find("#cloud-environment-actions-profile-key-project")).not.toBeNull(),
    );
    const trigger = page.get("#cloud-environment-actions-profile-key-project");
    expect(trigger.getAttribute("aria-label")).toBe("Environment actions");
    await page.settled(() => {
      if (trigger.getAttribute("aria-expanded") !== "true") page.press(trigger);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
    });
    await overlaySettled();
    TestBed.tick();
    const items = [...page.root.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map(text)).toEqual(["Pin", "Delete"]);
    page.press(items[0]!);
    await page.settled(() =>
      expect(page.server.calls("crabbox.images.pin")).toEqual([
        { checkpointId: "image-app", pinned: true },
      ]),
    );
  });

  it("offers the recovery of an uncertain capture and tells about a pending deletion", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({
      capture: { phase: "uncertain", selector: "capture-1", stale: false },
      retirement: { checkpointId: "image-old" },
    });
    const page = await openPage(server);
    await page.shows("Paused: uncertain");
    expect(words(page.section("Snapshot"))).toContain("Snapshot image-old is awaiting deletion.");
    await page.settled(() => expect(page.button("Recover").disabled).toBe(false));
    page.press(page.button("Recover"));
    await page.shows("Capture reservation cleared");
    expect(page.confirm.mock.lastCall?.[0]).toMatchObject({
      details: "capture-1",
      requiredAcknowledgement: expect.stringContaining("I stopped the capture"),
    });
  });

  it.each([
    ["provisioning", "Cancel: build-app", "Provisioning", "Build canceled"],
    ["failed", "Dismiss: build-app", "Failed", "Failed build dismissed"],
  ])("ends a %s build", async (state, action, label, notice) => {
    const server = createEnvironmentServer();
    server.world.environments = [build(state, { error: "No capacity" })];
    const page = await openPage(server);
    await page.settled(() => expect(page.button(action)).toBeInstanceOf(HTMLElement));
    expect(words(page.section("Snapshot"))).toContain(`${label} No capacity`);
    server.world.environments = [];
    page.press(page.button(action));
    await page.shows(notice);
    expect(page.server.calls("environments.destroy")).toEqual([{ environmentId: "build-app" }]);
  });

  it("keeps snapshots, builds and leases without a repository under Advanced", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = {
      ...localSnapshots({ projectLabel: undefined, projectRoot: undefined }),
      legacyLeases: [{ leaseId: "lease-1", selector: "lease-1", recoveryHint: "Stop it by hand." }],
    };
    server.world.environments = [build("failed", { id: "spare", details: { project: undefined } })];
    const page = await openPage(server);
    await page.settled(() => {
      const images = page.section("Machine images");
      expect(words(images)).toContain("linux-build Ready 01234567");
      expect(words(images)).toContain("linux-build · Failed");
      expect(words(images)).toContain("lease-1 Stop it by hand.");
    });
  });
});

describe("the cloud device of a repository", () => {
  it("is chosen from the profiles, and the focus stays in its place", async () => {
    const server = createEnvironmentServer(
      cloudConfig({ "linux-build": machineProfile(), large: machineProfile("beast") }),
    );
    const page = await openPage(server);
    await page.settled(() => expect(page.button("Change").disabled).toBe(false));
    page.press(page.button("Change"));
    const select = page.get<HTMLElement & { value: string }>(
      "cds-select",
      page.section("Cloud device"),
    );
    expect(
      [...select.querySelectorAll("cds-select-item")].map((item) =>
        item.getAttribute("data-value"),
      ),
    ).toEqual(["", "large", "linux-build"]);
    select.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: "large" } }));
    await page.settled(() => expect(page.button("Change").disabled).toBe(false));
    expect(server.patches.map(({ raw }) => JSON.parse(raw))).toEqual([
      { cloudWorkers: { projectProfiles: { [APP]: "large" } } },
    ]);
    page.press(page.button("Change"));
    page.press(page.button("Cancel", page.section("Cloud device")));
    await page.settled(() => expect(document.activeElement).toBe(page.button("Change")));
  });

  it("goes back to the stored choice when a save is refused", async () => {
    const server = createEnvironmentServer(
      cloudConfig(
        { "linux-build": machineProfile(), large: machineProfile("beast") },
        { projectProfiles: { [APP]: "linux-build" } },
      ),
    );
    server.patch = () => {
      throw new Error("refused");
    };
    const page = await openPage(server);
    await page.settled(() => expect(page.button("Change").disabled).toBe(false));
    page.press(page.button("Change"));
    const select = page.get<HTMLElement & { value: string }>(
      "cds-select",
      page.section("Cloud device"),
    );
    expect(select.value).toBe("linux-build");
    select.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: "large" } }));
    TestBed.tick();
    expect(select.value).toBe("large");
    await page.settled(() => {
      expect(page.find('[role="alert"]', page.section("Cloud device"))).not.toBeNull();
      expect(page.get<Field>("cds-select", page.section("Cloud device")).value).toBe("linux-build");
      expect(select.isConnected).toBe(true);
    });
  });

  it("cannot be set for a repository without a remote", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({ projectLabel: "Notes" });
    const page = await openPage(server);
    await page.shows("OpenClaw can’t identify this repository");
    expect(page.button("Change").disabled).toBe(true);
  });
});

describe("cloud device profiles", () => {
  const profiles = { linux: machineProfile("standard", { ttl: "8h", idleTimeout: "45m" }) };

  it("shows each with its facts and whether the gateway offers it", async () => {
    const server = createEnvironmentServer(cloudConfig({ ...profiles, other: { provider: "x" } }));
    server.catalog = () => [{ id: "linux", providerId: "crabbox" }];
    const page = await openPage(server);
    await page.settled(() => {
      expect(words(page.row("cloudWorkers.profiles.linux"))).toContain("Advertised");
    });
    expect(words(page.row("cloudWorkers.profiles.linux"))).toContain(
      "Crabbox backend: aws · Class: standard · Max lifetime: 8h · Idle stop: 45m",
    );
    expect(words(page.row("cloudWorkers.profiles.other"))).toContain("Provider: x Unavailable");
    expect(text(page.get(".settings-count", page.section("Cloud devices")))).toBe("2");
  });

  it("shows why the configuration could not be read, with a retry", async () => {
    const server = createEnvironmentServer(cloudConfig(profiles));
    server.read = () => {
      throw new Error("No configuration");
    };
    const page = await openPage(server);
    await page.shows("No configuration");
    server.read = undefined;
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.row("cloudWorkers.profiles.linux")).toBeTruthy());
    expect(text(page.root)).not.toContain("No configuration");
  });

  it("adds one, with the focus in the editor and back on its button", async () => {
    const page = await openPage(createEnvironmentServer(cloudConfig(profiles)));
    await page.settled(() => expect(page.button("Add profile").disabled).toBe(false));
    const add = page.button("Add profile");
    page.press(add);
    const editor = page.get("app-cloud-profile-editor");
    expect(editor.getAttribute("aria-label")).toBe("Add profile");
    await page.settled(() =>
      expect(document.activeElement).toBe(page.field("cloudWorkersPage.profile.id")),
    );
    page.press(page.button("Save"));
    expect(text(page.get('[role="alert"]', editor.lastElementChild!))).toMatch(/profile ID/u);
    expect(text(editor.lastElementChild)).toContain("Profile needs attention");

    page.type(page.field("cloudWorkersPage.profile.id"), "gpu");
    page.type(page.field("cloudWorkersPage.profile.backend"), "azure");
    page.type(page.field("cloudWorkersPage.profile.machineClass"), "beast");
    page.type(page.field("cloudWorkersPage.profile.ttl"), "8h");
    page.type(page.field("cloudWorkersPage.profile.idleTimeout"), "45m");
    page.type(page.field("cloudWorkersPage.profile.setup"), "command -v node");
    page.type(page.field("cloudWorkersPage.profile.readyWorkers"), "2");
    expect(text(editor.lastElementChild)).toContain("Save profile");
    page.press(page.button("Save"));
    await page.shows("Profile saved");
    expect(page.find("app-cloud-profile-editor")).toBeNull();
    expect(JSON.parse(page.server.patches[0]!.raw)).toMatchObject({
      cloudWorkers: {
        profiles: {
          gpu: {
            settings: { provider: "azure", class: "beast", setup: "command -v node" },
          },
        },
      },
    });
    await page.settled(() => expect(document.activeElement).toBe(add));
  });

  it("holds the fields while it saves, but not the focus of Save", async () => {
    const server = createEnvironmentServer(cloudConfig(profiles));
    const patch = Promise.withResolvers<unknown>();
    server.patch = () => patch.promise;
    const page = await openPage(server);
    await page.settled(() => expect(page.button("Edit: linux").disabled).toBe(false));
    page.press(page.button("Edit: linux"));
    expect(words(page.row("cloudWorkersPage.profile.id"))).toContain("linux");
    page.type(page.field("cloudWorkersPage.profile.backend"), "hetzner");
    const save = page.button("Save");
    save.focus();
    page.press(save);
    await page.settled(() => expect(save.getAttribute("aria-busy")).toBe("true"));
    expect(document.activeElement).toBe(save);
    expect(page.field("cloudWorkersPage.profile.backend").disabled).toBe(true);
    expect(page.button("Cancel").disabled).toBe(true);
    patch.reject(new Error("The write was lost"));
    await page.settled(() => expect(save.hasAttribute("aria-busy")).toBe(false));
    expect(page.field("cloudWorkersPage.profile.backend").value).toBe("hetzner");
    expect(
      text(page.find('[role="alert"]', page.get("app-cloud-profile-editor").lastElementChild!)),
    ).toContain("The write was lost");
  });

  it("opens the editor and the disclosure for a linked field", async () => {
    const page = await openPage(createEnvironmentServer(cloudConfig(profiles)), {
      url: `${PAGE_PATH}#cloudWorkersPage.profile.ttl`,
    });
    await page.settled(() => {
      expect(page.row("cloudWorkersPage.profile.ttl")).toBeTruthy();
      expect(page.get<HTMLDetailsElement>("details").open).toBe(true);
    });
  });

  it("deletes one after a confirmation", async () => {
    const page = await openPage(createEnvironmentServer(cloudConfig(profiles)));
    await page.settled(() => expect(page.button("Delete: linux").disabled).toBe(false));
    page.press(page.button("Delete: linux"));
    await page.shows("Saved. Changes apply without restarting the Gateway.");
    expect(page.confirm).toHaveBeenCalledOnce();
    expect(page.find('[id="cloudWorkers.profiles.linux"]')).toBeNull();
    expect(words(page.section("Cloud devices"))).toContain("No cloud device profiles yet.");
  });

  it("offers the advertised classes and takes the focus for a custom one", async () => {
    const server = createEnvironmentServer(cloudConfig(profiles));
    server.catalog = () => [
      {
        id: "linux",
        providerId: "crabbox",
        machines: [{ id: "standard", label: "Standard (4 CPU)" }],
      },
    ];
    const page = await openPage(server);
    await page.settled(() =>
      expect(words(page.row("cloudWorkers.profiles.linux"))).toContain("Advertised"),
    );
    page.press(page.button("Edit: linux"));
    const trigger = page.get("#cloud-worker-machine-class");
    expect(text(trigger)).toContain("Standard (4 CPU)");
    page.press(trigger);
    const custom = () =>
      [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((option) =>
        text(option)?.includes("Custom device class…"),
      );
    await page.settled(() => expect(custom()).toBeDefined());
    page.press(custom()!);
    const field = page.field("cloudWorkersPage.profile.machineClass");
    expect(field.value).toBe("standard");
    await page.settled(() => expect(document.activeElement).toBe(field));
    page.type(field, "beast");
    expect(page.field("cloudWorkersPage.profile.machineClass").value).toBe("beast");
  });
});

describe("the pool and the retention policy", () => {
  it("saves the pool limit, and shows a refused one in place of the help", async () => {
    const server = createEnvironmentServer(cloudConfig({}));
    server.world.environments = [build("ready", { details: { project: undefined } })];
    server.world.preparedPool = { maxTotal: 7 };
    const page = await openPage(server);
    const pool = () => page.field("cloudWorkers.preparedPool.maxTotal");
    await page.settled(() => expect(pool().getAttribute("placeholder")).toBe("7"));
    await page.settled(() => expect(pool().disabled).toBe(false));
    expect(pool()).toMatchObject({ label: "Pool limit", value: "" });
    page.type(pool(), "1.5");
    page.press(page.button("Save pool"));
    await page.settled(() =>
      expect(
        text(page.find('[role="alert"]', page.row("cloudWorkers.preparedPool.maxTotal"))),
      ).toBe("Enter a non-negative whole number or leave the field empty."),
    );
    page.type(pool(), "6");
    page.press(page.button("Save pool"));
    await page.settled(() => expect(server.patches).toHaveLength(1));
    expect(JSON.parse(server.patches[0]!.raw)).toEqual({
      cloudWorkers: { preparedPool: { maxTotal: 6 } },
    });
  });

  it("checks and saves how long snapshots are kept", async () => {
    const server = createEnvironmentServer(cloudConfig({}));
    const page = await openPage(server);
    const refresh = () => page.field("cloudWorkersPage.warmImages.refreshAfter");
    await page.settled(() => expect(refresh().disabled).toBe(false));
    expect(refresh().value).toBe("24h");
    page.type(refresh(), "5m");
    page.press(page.button("Save retention policy"));
    await page.shows("Enter 1h or more for Refresh after.");
    page.type(refresh(), "2h");
    expect(text(page.root)).not.toContain("Enter 1h or more");
    const keep = page.get("cds-select", page.row("cloudWorkersPage.warmImages.keepPrevious"));
    keep.dispatchEvent(new CustomEvent("cds-select-selected", { detail: { value: "Keep one" } }));
    page.press(page.button("Save retention policy"));
    await page.shows("Retention policy saved");
    expect(JSON.parse(server.patches[0]!.raw)).toEqual({
      plugins: {
        entries: {
          crabbox: {
            config: { warmImages: { refreshAfter: "2h", retainUnused: "14d", keepPrevious: 1 } },
          },
        },
      },
    });
  });
});

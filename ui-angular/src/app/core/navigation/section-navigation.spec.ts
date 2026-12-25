import { computed, createEnvironmentInjector, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createGatewayFixture } from "../adapters/testing/gateway-fixture";
import {
  createSectionItemsSource,
  forgetSectionLocation,
  rememberSectionLocation,
  sectionListsItems,
  sectionLocation,
} from "./section-navigation";

afterEach(() => {
  forgetSectionLocation("automations");
  forgetSectionLocation("portals");
});

const at = (search: string) => ({ route: "cron" as const, options: { search } });

it("remembers one location per section and gateway account", () => {
  const first = createGatewayFixture({ selfUser: { id: "a", name: "A" } });
  const second = createGatewayFixture();
  const location = at("?job=a");
  rememberSectionLocation(first.gateway, "automations", location);
  expect(sectionLocation(first.gateway, "automations")).toBe(location);
  rememberSectionLocation(first.gateway, "automations", at("?job=a"));
  expect(sectionLocation(first.gateway, "automations")).toBe(location);
  expect(sectionLocation(second.gateway, "automations")).toBeNull();
  expect(sectionLocation(first.gateway, "portals")).toBeNull();
  first.publish({ selfUser: { id: "b", name: "B" } });
  expect(sectionLocation(first.gateway, "automations")).toBeNull();
});

it("forgets one section and leaves the other", () => {
  const { gateway } = createGatewayFixture();
  const portal = { route: "portals" as const, options: { search: "?portal=p1" } };
  rememberSectionLocation(gateway, "automations", at("?job=a"));
  rememberSectionLocation(gateway, "portals", portal);
  rememberSectionLocation(gateway, "automations", null);
  expect(sectionLocation(gateway, "automations")).toBeNull();
  expect(sectionLocation(gateway, "portals")).toBe(portal);
});

it("is tracked by a computed", () => {
  const { gateway } = createGatewayFixture();
  const search = computed(() => sectionLocation(gateway, "automations")?.options.search);
  expect(search()).toBeUndefined();
  rememberSectionLocation(gateway, "automations", at("?job=a"));
  expect(search()).toBe("?job=a");
  rememberSectionLocation(gateway, "automations", at("?job=b"));
  expect(search()).toBe("?job=b");
});

it("reports an empty section only while its source says so", () => {
  const items = signal<boolean | undefined>(undefined);
  const parent = TestBed.inject(EnvironmentInjector);
  const first = createEnvironmentInjector([], parent);
  first.runInContext(() => createSectionItemsSource("automations", items));
  expect(sectionListsItems("automations")).toBe(true);
  items.set(false);
  expect(sectionListsItems("automations")).toBe(false);
  expect(sectionListsItems("portals")).toBe(true);
  const second = createEnvironmentInjector([], parent);
  second.runInContext(() => createSectionItemsSource("automations", () => true));
  first.destroy();
  expect(sectionListsItems("automations")).toBe(true);
  second.destroy();
  expect(sectionListsItems("automations")).toBe(true);
});

import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createControlUiSettingsComponents } from "./settings-components";

const settings = {
  "plugin.fixture.schedule": { label: "Schedule" },
  "plugin.fixture.phase.*": { label: "Phase" },
};

function fixture() {
  const abort = new AbortController();
  onTestFinished(() => abort.abort());
  const components = createControlUiSettingsComponents(
    TestBed.inject(EnvironmentInjector),
    abort.signal,
    settings,
  );
  const place = () => {
    const container = document.body.appendChild(document.createElement("div"));
    onTestFinished(() => container.remove());
    return container;
  };
  return { abort, components, place };
}

describe("components of a settings view", () => {
  it("draws declared setting IDs on host rows and refuses undeclared ones", () => {
    const { components, place } = fixture();
    const row = place();
    const handle = components.mountRow(row, {
      setting: "plugin.fixture.phase.deep",
      title: "Deep",
    });
    const element = row.querySelector<HTMLElement>(".settings-row")!;
    expect(element.id).toBe("plugin.fixture.phase.deep");
    expect(
      element.querySelector("#plugin\\.fixture\\.phase\\.deep-title")?.textContent?.trim(),
    ).toBe("Deep");
    const info = place();
    components.mountNavigation(info, { info: true, title: "Open", onClick: () => {} });
    expect(info.querySelector(".settings-row")?.hasAttribute("data-settings-info")).toBe(true);

    const refusal =
      'Setting ID "gateway.port" is not declared for this Settings view. Declare it in openclaw.plugin.json controlUi.settingsViews[].settings.';
    const refused = place();
    expect(() => components.mountRow(refused, { setting: "gateway.port", title: "Port" })).toThrow(
      refusal,
    );
    expect(refused.childElementCount).toBe(0);
    expect(refused.className).toBe("");
    expect(() =>
      components.mountNavigation(refused, { setting: "gateway.port", title: "Port", onClick() {} }),
    ).toThrow(refusal);
    expect(() => handle.update({ setting: "gateway.port", title: "Port" })).toThrow(refusal);
    expect(element.id).toBe("plugin.fixture.phase.deep");
  });

  it("places the nodes of the plugin itself, and follows updates at once", () => {
    const { components, place } = fixture();
    const first = document.createElement("p");
    first.textContent = "First";
    const second = document.createElement("p");
    second.textContent = "Second";
    const container = place();
    const section = components.mountSection(container, { title: "Memory", content: first });
    const group = container.querySelector(".settings-group")!;
    expect(container.querySelector("h2")?.textContent?.trim()).toBe("Memory");
    expect([...group.children]).toEqual([first]);
    section.update({ title: "Notes", content: second });
    expect(container.querySelector("h2")?.textContent?.trim()).toBe("Notes");
    expect([...group.children]).toEqual([second]);

    const control = document.createElement("button");
    const description = document.createElement("em");
    const rowPlace = place();
    const row = components.mountRow(rowPlace, { title: "Engine", description, control });
    expect(description.closest(".settings-row__desc")).not.toBeNull();
    expect(control.closest(".settings-row__control")).not.toBeNull();
    row.update({ title: "Engine", description: "Plain words", control: "On" });
    expect(description.isConnected).toBe(false);
    expect(control.isConnected).toBe(false);
    expect(rowPlace.querySelector(".settings-row__desc")?.textContent).toBe("Plain words");
    expect(rowPlace.querySelector(".settings-row__control")?.textContent?.trim()).toBe("On");
    row.dispose();
    expect(rowPlace.childElementCount).toBe(0);
    expect(() => row.update({ title: "Late" })).toThrow("This Settings component has ended.");
  });

  it("draws a status, a value and a lobster", () => {
    const { components, place } = fixture();
    const status = place();
    components.mountStatus(status, { kind: "ok", label: "Ready" });
    expect(status.querySelector(".settings-status")?.getAttribute("data-kind")).toBe("ok");
    expect(status.textContent).toContain("Ready");
    const value = place();
    components.mountValue(value, { value: 12, mono: true }).update({ value: "0" });
    expect(value.querySelector(".settings-row__value")?.textContent).toBe("0");
    expect(value.querySelector(".settings-row__value--mono")).toBeNull();
    const lobster = place();
    const pet = components.mountLobster(lobster, { seed: "main", sleeping: true });
    const drawing = lobster.querySelector("svg.lobster-pet__svg")!;
    expect(drawing.childElementCount).toBeGreaterThan(0);
    pet.update({ seed: "main", grumpy: true });
    expect(lobster.querySelector("svg.lobster-pet__svg")).toBe(drawing);
  });

  it("ends every component and callback with the view", () => {
    const { abort, components, place } = fixture();
    const container = place();
    const onClick = vi.fn();
    const handle = components.mountNavigation(container, { title: "Open", onClick });
    const button = container.querySelector("button")!;
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
    abort.abort();
    expect(container.childElementCount).toBe(0);
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
    expect(() => handle.update({ title: "Late", onClick })).toThrow();
    expect(() => components.mountValue(container, { value: 1 })).toThrow();
  });
});

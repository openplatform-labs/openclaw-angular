import { signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ControlUiViewContext } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { createInertViewHost } from "@ui/plugins/control-ui-view.test-support.ts";
import { expect, it, vi } from "vitest";
import { flush, waitFor } from "../../../chat/tools/cards/testing/settle";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { provideContext } from "../testing/plugin-host";
import { PluginPanel } from "./plugin-panel";

it("keeps the panel of a plugin while another one is shown, and follows the session", async () => {
  const update = vi.fn<(context: ControlUiViewContext<unknown>) => void>();
  const dispose = vi.fn();
  const mount = vi.fn((container: HTMLElement, context: ControlUiViewContext<unknown>) => {
    const field = document.createElement("input");
    field.value = "Panel draft";
    container.append(field);
    update(context);
    return { update, dispose };
  });
  const alive = new AbortController().signal;
  const registration = {
    key: "fixture/notes",
    pluginId: "fixture",
    value: { mount },
    host: createInertViewHost(alive),
    signal: alive,
  };
  provideContext({
    plugins: {
      registrations: () => [registration],
      subscribe: () => () => {},
      reportError: vi.fn(),
    },
  } as unknown as ApplicationContext);
  const presented = signal(true);
  const sessionKey = signal("agent:main:first");
  const slots: string[] = [];
  const { host, unmount } = mountView(PluginPanel, {
    slot: "plugin:fixture/notes",
    data: {
      state: {
        get sessionKey() {
          return sessionKey();
        },
      },
      agentId: "main",
      isPluginPanelPresented: (slot: string) => {
        slots.push(slot);
        return { owner: new EventTarget(), isPresented: presented };
      },
    },
  });
  await waitFor(() => expect(mount).toHaveBeenCalledOnce());
  expect(host.querySelector("openclaw-plugin-view[data-sidebar-panel-host]")).not.toBeNull();
  expect(slots[0]).toBe("plugin:fixture/notes");
  const field = host.querySelector("input");
  presented.set(false);
  await waitFor(() => expect(update.mock.lastCall?.[0].presented).toBe(false));
  presented.set(true);
  await waitFor(() => expect(update.mock.lastCall?.[0].presented).toBe(true));
  expect(host.querySelector("input")).toBe(field);
  expect(field?.value).toBe("Panel draft");

  sessionKey.set("agent:main:second");
  flush();
  await waitFor(() => expect(mount).toHaveBeenCalledTimes(2));
  expect(update.mock.lastCall?.[0].props).toEqual({
    sessionKey: "agent:main:second",
    agentId: "main",
  });
  expect(dispose).toHaveBeenCalledOnce();
  unmount();
  expect(dispose).toHaveBeenCalledTimes(2);
});

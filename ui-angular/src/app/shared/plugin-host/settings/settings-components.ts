import {
  type Binding,
  type EnvironmentInjector,
  inputBinding,
  signal,
  type Type,
  untracked,
} from "@angular/core";
import type { ControlUiComponentHandle } from "@openclaw-src/plugin-sdk/control-ui-components.ts";
import type { ControlUiSettingsComponents } from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import type { PluginManifestControlUiSettingsView } from "@openclaw-src/plugins/manifest-types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { declaredPluginSetting } from "@ui/plugins/plugin-setting-id.ts";
import { SettingsStatus, SettingsValue } from "../../settings-kit/settings-status";
import { attachComponent } from "../components/component-mount";
import {
  PluginSettingsLobster,
  PluginSettingsNavigation,
  PluginSettingsRow,
  PluginSettingsSection,
} from "./settings-views";

/** `components` of a settings view of a plugin. They draw at once, and end with `signal`. */
export function createControlUiSettingsComponents(
  environment: EnvironmentInjector,
  signalOfView: AbortSignal,
  settings: PluginManifestControlUiSettingsView["settings"],
): ControlUiSettingsComponents {
  function mount<P extends object>(
    component: Type<unknown>,
    /** The inputs. Every call has to name the same ones. It may refuse the props. */
    inputs: (props: P) => Readonly<Record<string, unknown>>,
    className?: string,
  ) {
    return (container: HTMLElement, initial: P): ControlUiComponentHandle<P> => {
      signalOfView.throwIfAborted();
      const values = signal(inputs(initial));
      if (className) {
        container.classList.add(className);
      }
      const bindings = Object.keys(untracked(values)).map((name): Binding =>
        inputBinding(name, () => values()[name]),
      );
      const mounted = attachComponent(environment, component, { bindings });
      const draw = () => untracked(() => mounted.ref.changeDetectorRef.detectChanges());
      container.append(mounted.element);
      draw();
      let active = true;
      const dispose = () => {
        if (!active) {
          return;
        }
        active = false;
        stopAbort();
        mounted.remove();
      };
      const stopAbort = listen(signalOfView, "abort", dispose, { once: true });
      return {
        update(next) {
          signalOfView.throwIfAborted();
          if (!active) {
            throw new Error("This Settings component has ended.");
          }
          values.set(inputs(next));
          draw();
        },
        dispose,
      };
    };
  }
  const admit = <P extends { setting?: string }>(row: P) => ({
    ...row,
    setting: row.setting === undefined ? undefined : declaredPluginSetting(settings, row.setting),
  });
  return {
    mountSection: mount(PluginSettingsSection, (props) => ({ props })),
    mountRow: mount(PluginSettingsRow, (props) => ({ props: admit(props) }), "settings-row-mount"),
    mountStatus: mount(SettingsStatus, ({ kind, label }) => ({ kind, label })),
    mountValue: mount(SettingsValue, ({ value, mono = false }) => ({ value, mono })),
    mountNavigation: mount(
      PluginSettingsNavigation,
      (props) => ({
        props: {
          ...admit(props),
          onClick: () => {
            signalOfView.throwIfAborted();
            props.onClick();
          },
        },
      }),
      "settings-row-mount",
    ),
    mountLobster: mount(PluginSettingsLobster, (props) => ({ props })),
  };
}

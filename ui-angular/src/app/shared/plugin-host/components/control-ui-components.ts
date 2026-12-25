import {
  type Binding,
  inputBinding,
  outputBinding,
  signal,
  type Type,
  untracked,
} from "@angular/core";
import type {
  ControlUiAgentAvatarProps,
  ControlUiAgentPickerProps,
  ControlUiAppearanceGlyphProps,
  ControlUiAppearancePickerProps,
  ControlUiComponentHandle,
  ControlUiComponents,
  ControlUiDashboardProps,
  ControlUiDialogProps,
  ControlUiSelectPickerProps,
  ControlUiSessionSummaryProps,
} from "@openclaw-src/plugin-sdk/control-ui-components.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  sharedAgentIdentityProjection,
  sharedAgentsProjection,
} from "@ui/lib/reactive/shared-application-projections.ts";
import type { AppearanceChange } from "../../brand/appearance-picker";
import { appearanceColor } from "../../brand/appearance-glyph";
import { loadPluginStyles } from "../styles/plugin-styles";
import { type AttachedComponent, attachComponent } from "./component-mount";
import { loadPluginDashboard } from "./dashboard";
import { pluginEnvironment } from "./environment";

type Source = { subscribe(notify: () => void): () => void };

type Definition<P> = {
  load(): Promise<Type<unknown>>;
  /** The inputs. Every call has to name the same ones. */
  inputs(props: P, context: () => ApplicationContext): Readonly<Record<string, unknown>>;
  /** What the person does, for the callbacks of the plugin. */
  outputs?(props: () => P): Readonly<Record<string, (value: never) => void>>;
  /** What the inputs read from the application. */
  sources?(context: ApplicationContext): Source[];
  hydrate?(props: P, context: ApplicationContext): void;
  /** Runs before the element goes on the page and with every update. */
  apply?(element: HTMLElement, props: P): void;
  /** The nodes for the ng-content of the component. */
  content?(props: P): Node[];
  /** Ends with the component. */
  acquire?(): () => void;
};

/**
 * `host.components` of the plugin SDK: our Angular components, mounted into containers of a plugin
 * that knows nothing about Angular.
 */
export function createControlUiComponents(options: {
  current: () => ApplicationContext;
  signal: AbortSignal;
  onError: (error: unknown) => void;
}): ControlUiComponents {
  function component<P>(
    definition: Definition<P>,
  ): (container: HTMLElement, initial: P) => ControlUiComponentHandle<P> {
    return (container, initial) => {
      let props = initial;
      let active = true;
      let mounted: AttachedComponent<unknown> | undefined;
      let publish = () => {};
      const cleanups: (() => void)[] = [];
      const current = () => {
        if (!active) {
          throw new Error("This plugin component has been disposed.");
        }
        options.signal.throwIfAborted();
        return options.current();
      };
      const latest = () => {
        current();
        return props;
      };
      current();

      const dispose = () => {
        if (!active) {
          return;
        }
        active = false;
        stopAbort();
        cleanups.splice(0).forEach((cleanup) => cleanup());
        mounted?.remove();
        mounted = undefined;
      };
      const stopAbort = listen(options.signal, "abort", dispose, { once: true });
      const fail = (error: unknown) => {
        if (active) {
          dispose();
          options.onError(error);
        }
      };

      const mount = (type: Type<unknown>) => {
        const context = current();
        definition.hydrate?.(props, context);
        const values = signal(definition.inputs(props, current));
        const bindings: Binding[] = [
          ...Object.keys(values()).map((name) => inputBinding(name, () => values()[name])),
          ...Object.entries(definition.outputs?.(latest) ?? {}).map(([name, listener]) =>
            outputBinding<never>(name, listener),
          ),
        ];
        const content = definition.content?.(props);
        loadPluginStyles();
        if (definition.acquire) {
          cleanups.push(definition.acquire());
        }
        mounted = attachComponent(pluginEnvironment(context), type, {
          bindings,
          ...(content && { projectableNodes: [content] }),
        });
        definition.apply?.(mounted.element, props);
        publish = () => {
          try {
            definition.hydrate?.(props, current());
            values.set(definition.inputs(props, current));
          } catch (error) {
            fail(error);
          }
        };
        for (const source of definition.sources?.(context) ?? []) {
          cleanups.push(source.subscribe(publish));
        }
        container.append(mounted.element);
      };

      void definition
        .load()
        .then((type) => {
          if (active && !options.signal.aborted) {
            untracked(() => mount(type));
          }
        })
        .catch(fail);

      return {
        update(next) {
          current();
          props = next;
          untracked(() => {
            if (mounted) {
              definition.apply?.(mounted.element, props);
            }
            publish();
          });
        },
        dispose,
      };
    };
  }

  return {
    mountFilePreview(container, { files, index = 0, returnFocusTarget, onClose }) {
      const load = (file: (typeof files)[number]): ImageLightboxItem => {
        if ("contents" in file) {
          return { title: file.name, src: "", document: { contents: file.contents } };
        }
        const src = URL.createObjectURL(file.image);
        return {
          title: file.name,
          src,
          mimeType: file.image.type,
          release: () => URL.revokeObjectURL(src),
        };
      };
      const selected = files[index];
      if (!selected) {
        throw new RangeError("Choose a file in the preview list.");
      }
      let initial: ImageLightboxItem | undefined;
      let item: ImageLightboxItem | undefined;
      return component<undefined>({
        load: () =>
          import("../../lightbox/image-lightbox").then(({ ImageLightbox }) => ImageLightbox),
        acquire: () => () => initial?.release?.(),
        inputs: () => {
          initial ??= load(selected);
          item ??= {
            title: selected.name,
            src: "",
            gallery: {
              index,
              filePreview: { initial, returnFocusTarget },
              items: files.map((file) => async () => load(file)),
            },
          };
          return { item };
        },
        outputs: () => ({ closeRequest: () => onClose() }),
      })(container, undefined).dispose;
    },

    resolveAppearanceColor(value) {
      options.current();
      options.signal.throwIfAborted();
      return appearanceColor(value);
    },

    mountAgentAvatar: component<ControlUiAgentAvatarProps>({
      load: () => import("../../identity/agent-avatar").then(({ AgentAvatar }) => AgentAvatar),
      inputs: (props, current) => {
        const { agents, agentIdentity } = current();
        const roster = agents.state.agentsList;
        const id = props.agentId || roster?.defaultId || "";
        const option: AgentSelectOption = {
          value: id,
          label: props.label,
          agent: roster?.agents.find((agent) => agent.id === id) ?? { id },
        };
        return { option, identity: agentIdentity.get(id) };
      },
      sources: (context) => [
        sharedAgentsProjection(context.agents),
        sharedAgentIdentityProjection(context.agentIdentity),
      ],
      hydrate: (props, context) => {
        const id = props.agentId || context.agents.state.agentsList?.defaultId || "";
        void context.agentIdentity.ensure([id]);
      },
    }),

    mountAppearancePicker: component<ControlUiAppearancePickerProps>({
      load: () =>
        import("../../brand/appearance-picker").then(({ AppearancePicker }) => AppearancePicker),
      inputs: ({ icon, color, disabled = false, clearable = true }) => ({
        icon,
        color,
        disabled,
        clearable,
      }),
      outputs: (props) => ({
        appearanceChange: ({ icon, color }: AppearanceChange) => props().onChange({ icon, color }),
      }),
    }),

    mountAppearanceGlyph: component<ControlUiAppearanceGlyphProps>({
      load: () =>
        import("../../brand/appearance-glyph").then(({ AppearanceGlyph }) => AppearanceGlyph),
      inputs: ({ icon, color, fallback }) => ({ icon, color, fallback }),
    }),

    mountDialog(container, initial) {
      let content: HTMLElement | undefined;
      let returnFocusTarget: HTMLElement | null | undefined;
      let classes: string[] = [];
      const initialFocus = () =>
        content?.matches("[autofocus]")
          ? content
          : (content?.querySelector<HTMLElement>("[autofocus]") ?? null);
      return component<ControlUiDialogProps>({
        load: () => import("../../dialogs/modal-dialog").then(({ ModalDialog }) => ModalDialog),
        inputs: (props) => {
          // Without the property an update leaves the target alone.
          returnFocusTarget =
            props.returnFocusTarget === undefined ? returnFocusTarget : props.returnFocusTarget;
          const { label, description = "" } = props;
          return { label, description, initialFocus, returnFocusTarget };
        },
        outputs: (props) => ({
          modalCancel: (event: Event) => {
            if (props().onCancel() === false) {
              event.preventDefault();
            }
          },
        }),
        content: (props) => {
          content = props.content;
          return [content];
        },
        apply: (element, props) => {
          element.dataset["pluginDialog"] = "";
          element.classList.remove(...classes);
          classes = props.className?.split(/\s+/u).filter(Boolean) ?? [];
          element.classList.add(...classes);
          element.style.cssText = props.style ?? "";
          if (content !== props.content) {
            content?.replaceWith(props.content);
            content = props.content;
          }
        },
      })(container, initial);
    },

    mountAgentPicker: component<ControlUiAgentPickerProps>({
      load: () => import("../../identity/agent-select").then(({ AgentSelect }) => AgentSelect),
      inputs: (props, current) => {
        const agents = current().agents.state.agentsList?.agents ?? [];
        let agentsById: Map<string, (typeof agents)[number]> | undefined;
        if (props.options.length > 1) {
          agentsById = new Map();
          for (const agent of agents) {
            const { id } = agent;
            if (!agentsById.has(id)) {
              agentsById.set(id, agent);
            }
          }
        }
        const choices = props.options.map((option): AgentSelectOption => {
          if (!option.agent) {
            return { ...option, agent: undefined };
          }
          const { id } = option.agent;
          const live = agentsById ? agentsById.get(id) : agents.find((agent) => agent.id === id);
          return { ...option, agent: live ?? option.agent };
        });
        return {
          options: choices,
          value: props.value,
          placeholder: props.placeholder ?? "",
          label: props.accessibleLabel,
          menuLabel: props.menuLabel ?? "",
          variant: props.variant ?? "default",
          disabled: props.disabled ?? false,
        };
      },
      outputs: (props) => ({ valueChange: (value: string) => props().onSelect(value) }),
      sources: (context) => [sharedAgentsProjection(context.agents)],
    }),

    mountSelectPicker: component<ControlUiSelectPickerProps>({
      load: () => import("../../select/select-picker").then(({ SelectPicker }) => SelectPicker),
      inputs: (props) => ({
        options: props.options,
        value: props.value,
        label: props.accessibleLabel,
        searchable: props.searchable ?? false,
        disabled: props.disabled ?? false,
      }),
      outputs: (props) => ({ valueChange: (value: string) => props().onSelect(value) }),
      apply: (element) => element.classList.add("settings-select"),
    }),

    mountSessionSummary: component<ControlUiSessionSummaryProps>({
      load: () =>
        import("../session-summary/session-summary").then(
          ({ PluginSessionSummary }) => PluginSessionSummary,
        ),
      inputs: ({ session, presented }, current) => {
        const { gateway, agents, agentIdentity } = current();
        return {
          session,
          gateway,
          agents: agents.state.agentsList?.agents ?? [],
          agentIdentity,
          presented,
        };
      },
      sources: (context) => [sharedAgentsProjection(context.agents)],
    }),

    mountDashboard: component<ControlUiDashboardProps>({
      load: loadPluginDashboard,
      inputs: (props, current) => {
        const { snapshot } = current().gateway;
        const access = readGatewayOperatorAccess(snapshot);
        return {
          session: props.session,
          client: snapshot.client,
          connected: snapshot.phase === "connected",
          canMutate: props.canMutate && access.canWrite,
          canGrant: props.canGrant && access.canGrantApprovals,
          presented: props.presented ?? true,
        };
      },
      sources: (context) => [context.gateway],
    }),
  };
}

import { computed, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import {
  providerDisplayLabel,
  type ProviderPresentation,
} from "@ui/components/provider-icon-data.ts";
import { registerModelFavoritesEnglish } from "@ui/i18n/locales/en-model-favorites.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  loadModelProviderOrder,
  saveModelProviderOrder,
} from "@ui/pages/chat/components/model-provider-order.ts";
import { createMediaQuery } from "../../../shared/content/platform";
import { FAVORITES_GROUP } from "./model-groups";

registerEnglishCatalog(registerModelFavoritesEnglish);

/** The height of a tab with its gap. The other tabs make room for the dragged one. */
const TAB_STEP = 38;

export interface ProviderRailOptions {
  readonly providers: readonly string[];
  readonly favorites: boolean;
  readonly targets: readonly { readonly id: string; readonly label: string }[];
  readonly active: string | undefined;
  readonly disabled: boolean;
}

export interface ProviderTab {
  readonly id: string;
  readonly kind: "favorites" | "provider" | "target";
  readonly label: string;
  readonly presentation: ProviderPresentation | undefined;
  readonly selected: boolean;
  readonly tabIndex: 0 | -1;
  readonly draggable: boolean;
  readonly dragging: boolean;
  /** Pixels, along the rail. */
  readonly shift: number;
}

export interface ProviderRail {
  readonly tabs: Signal<readonly ProviderTab[]>;
  readonly orientation: Signal<"horizontal" | "vertical">;
  /** How far the dragged tab is from where it was taken. Null while nothing is dragged. */
  readonly dragOffset: Signal<{ readonly x: number; readonly y: number } | null>;
  /** The new place of a moved tab, for a live region. */
  readonly announcement: Signal<string>;
  select(id: string): void;
  /** Returns the tab that takes the focus. */
  keydown(id: string, event: KeyboardEvent, rtl?: boolean): string | undefined;
  dragStart(id: string, event: DragEvent): void;
  /** For the whole rail. */
  dragMove(event: DragEvent): void;
  dragOver(id: string, event: DragEvent): void;
  drop(id: string, event: DragEvent): void;
  dragEnd(): void;
}

function mergeProviderOrder(saved: readonly string[], live: readonly string[]): string[] {
  return [...saved.filter((id) => live.includes(id)), ...live.filter((id) => !saved.includes(id))];
}

/**
 * The providers next to the list of models. The person can put them in another order, which this
 * browser remembers.
 *
 * Port of ui/src/pages/chat/components/chat-model-provider-rail.tsx. Create it in an injection
 * context.
 */
export function createProviderRail(
  options: Signal<ProviderRailOptions>,
  presentation: (provider: string) => ProviderPresentation | undefined,
  onSelect: (id: string) => void,
): ProviderRail {
  const horizontal = createMediaQuery("(max-width: 640px)");
  const order = signal(loadModelProviderOrder());
  const providers = computed(() => mergeProviderOrder(order(), options().providers));
  const providerLabel = (id: string) => providerDisplayLabel(id, presentation(id));
  const items = computed(() => {
    const { favorites, targets } = options();
    return [
      ...(favorites
        ? [
            {
              id: FAVORITES_GROUP,
              kind: "favorites" as const,
              label: t("chat.modelFavorites.label"),
            },
          ]
        : []),
      ...providers().map((id) => ({ id, kind: "provider" as const, label: providerLabel(id) })),
      ...targets.map(({ id, label }) => ({
        id: `target:${id}`,
        kind: "target" as const,
        label,
      })),
    ];
  });
  const focusable = linkedSignal<
    { readonly active: string | undefined; readonly ids: readonly string[] },
    string | undefined
  >({
    source: () => ({
      active: options().active,
      ids: options().disabled ? [] : items().map(({ id }) => id),
    }),
    computation: ({ active, ids }, previous) =>
      previous?.source.active === active && previous?.value && ids.includes(previous.value)
        ? previous.value
        : active !== undefined && ids.includes(active)
          ? active
          : ids[0],
  });
  const source = signal<{ readonly id: string; readonly x: number; readonly y: number } | null>(
    null,
  );
  const drag = signal<{ readonly from: number; readonly to: number } | null>(null);
  const dragOffset = signal<{ readonly x: number; readonly y: number } | null>(null);
  const announcement = signal("");

  const isProvider = (id: string) => providers().includes(id);
  const shiftOf = (index: number) => {
    const current = drag();
    if (!current || index < 0 || index === current.from) {
      return 0;
    }
    return current.from < index && index <= current.to
      ? -TAB_STEP
      : current.to <= index && index < current.from
        ? TAB_STEP
        : 0;
  };
  const move = (id: string, to: number) => {
    const current = providers();
    const from = current.indexOf(id);
    if (from < 0 || to < 0 || to >= current.length || from === to) {
      return;
    }
    const next = current.toSpliced(from, 1).toSpliced(to, 0, id);
    order.set(next);
    saveModelProviderOrder(next);
    announcement.set(`${providerLabel(id)}, ${to + 1} / ${next.length}`);
  };
  const dragEnd = () => {
    source.set(null);
    drag.set(null);
    dragOffset.set(null);
  };
  const select = (id: string) =>
    untracked(() => {
      if (options().disabled) {
        return;
      }
      focusable.set(id);
      if (id !== options().active) {
        onSelect(id);
      }
    });

  return {
    tabs: computed(() => {
      const { active, disabled } = options();
      const order = providers();
      return items().map(({ id, kind, label }) => {
        const index = order.indexOf(id);
        return {
          id,
          kind,
          label,
          presentation: kind === "provider" ? presentation(id) : undefined,
          selected: active === id,
          tabIndex: focusable() === id ? 0 : -1,
          draggable: kind === "provider" && !disabled,
          dragging: kind === "provider" && drag()?.from === index,
          shift: kind === "provider" ? shiftOf(index) : 0,
        };
      });
    }),
    orientation: computed(() => (horizontal() ? "horizontal" : "vertical")),
    dragOffset: dragOffset.asReadonly(),
    announcement: announcement.asReadonly(),
    select,
    keydown: (id, event, rtl = false) =>
      untracked(() => {
        if (options().disabled || event.defaultPrevented) {
          return undefined;
        }
        const offset = ["ArrowUp", "ArrowLeft"].includes(event.key)
          ? -1
          : ["ArrowDown", "ArrowRight"].includes(event.key)
            ? 1
            : 0;
        if (event.altKey && offset && isProvider(id)) {
          event.preventDefault();
          move(id, providers().indexOf(id) + offset);
          return id;
        }
        if (event.altKey || event.ctrlKey || event.metaKey) {
          return undefined;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) {
            select(id);
          }
          return undefined;
        }
        const ids = items().map((item) => item.id);
        // Up and down always follow the list. Left and right follow the direction of the text.
        const step = rtl && ["ArrowLeft", "ArrowRight"].includes(event.key) ? -offset : offset;
        const next =
          event.key === "Home"
            ? ids[0]
            : event.key === "End"
              ? ids.at(-1)
              : step
                ? ids[(ids.indexOf(id) + step + ids.length) % ids.length]
                : undefined;
        if (next !== undefined) {
          event.preventDefault();
          select(next);
        }
        return next;
      }),
    dragStart: (id, event) =>
      untracked(() => {
        if (!isProvider(id) || options().disabled) {
          event.preventDefault();
          return;
        }
        source.set({ id, x: event.clientX, y: event.clientY });
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", id);
        }
      }),
    dragMove: (event) =>
      untracked(() => {
        const origin = source();
        if (origin) {
          event.stopPropagation();
          dragOffset.set({ x: event.clientX - origin.x, y: event.clientY - origin.y });
        }
      }),
    dragOver: (id, event) =>
      untracked(() => {
        const dragged = source();
        if (!dragged || !isProvider(id)) {
          return;
        }
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "move";
        }
        const from = providers().indexOf(dragged.id);
        const to = providers().indexOf(id);
        drag.update((current) =>
          current?.from === from && current.to === to ? current : { from, to },
        );
      }),
    drop: (id, event) =>
      untracked(() => {
        const dragged = source();
        event.preventDefault();
        if (dragged && isProvider(id)) {
          event.stopPropagation();
          move(dragged.id, providers().indexOf(id));
        }
        dragEnd();
      }),
    dragEnd,
  };
}

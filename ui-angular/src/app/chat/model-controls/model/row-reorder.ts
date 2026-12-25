import { signal } from "@angular/core";

export type DropSide = "before" | "after";

/** For one row. The view connects the events of the row. */
export interface RowReorder {
  readonly disabled: boolean;
  readonly dragging: boolean;
  /** Where the dragged row would land. */
  readonly indicator: DropSide | undefined;
  onDragStart(event: DragEvent): void;
  onDragEnd(): void;
  onDragOver(event: DragEvent): void;
  onDragLeave(event: DragEvent): void;
  onDrop(event: DragEvent): void;
  /** Alt with an arrow key moves the row by one place. */
  onMove(offset: number): void;
}

/** Port of ui/src/pages/chat/components/chat-model-row-reorder.ts. */
export function createRowReorder(options: {
  /** Rows only move within one scope. Undefined allows none. */
  readonly scope: () => object | undefined;
  readonly rows: () => readonly string[];
  readonly disabled: () => boolean;
  readonly move: (source: string, destination: string, side: DropSide, keyboard: boolean) => void;
}): (model: string) => RowReorder {
  const source = signal<{ readonly model: string; readonly scope: object } | undefined>(undefined);
  const drop = signal<{ readonly model: string; readonly side: DropSide } | undefined>(undefined, {
    equal: (left, right) => left?.model === right?.model && left?.side === right?.side,
  });
  const end = () => {
    source.set(undefined);
    drop.set(undefined);
  };
  const indexOf = (model: string) => options.rows().indexOf(model);

  return (model) => {
    const slot = (event: DragEvent): { source: string; side: DropSide } | undefined => {
      const dragged = source();
      const row = event.currentTarget;
      if (
        !dragged ||
        dragged.scope !== options.scope() ||
        options.disabled() ||
        !(row instanceof Element)
      ) {
        return undefined;
      }
      const from = indexOf(dragged.model);
      const to = indexOf(model);
      const { top, height } = row.getBoundingClientRect();
      const side = event.clientY < top + height / 2 ? "before" : "after";
      // Next to itself the row would stay where it is.
      return from < 0 || to < 0 || from === to || from === to - (side === "before" ? 1 : -1)
        ? undefined
        : { source: dragged.model, side };
    };
    return {
      get disabled() {
        return options.disabled();
      },
      get dragging() {
        const dragged = source();
        return dragged?.model === model && dragged.scope === options.scope();
      },
      get indicator() {
        const target = drop();
        return target?.model === model ? target.side : undefined;
      },
      onDragStart(event) {
        const scope = options.scope();
        if (!scope || options.disabled() || !event.dataTransfer) {
          event.preventDefault();
          return;
        }
        source.set({ model, scope });
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("application/x-openclaw-model-row", "move");
      },
      onDragEnd: end,
      onDragOver(event) {
        const target = slot(event);
        if (!target || !event.dataTransfer) {
          drop.set(undefined);
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        drop.set({ model, side: target.side });
      },
      onDragLeave(event) {
        if (
          event.currentTarget instanceof Element &&
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        ) {
          return;
        }
        drop.update((target) => (target?.model === model ? undefined : target));
      },
      onDrop(event) {
        const target = slot(event);
        if (!target) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        end();
        options.move(target.source, model, target.side, false);
      },
      onMove(offset) {
        const index = indexOf(model);
        const destination = index < 0 ? undefined : options.rows()[index + offset];
        if (destination && !options.disabled()) {
          options.move(model, destination, offset < 0 ? "before" : "after", true);
        }
      },
    };
  };
}

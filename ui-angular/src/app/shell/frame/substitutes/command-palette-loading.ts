import { signal } from "@angular/core";
import type { ShellNavigationCapability } from "@ui/app/app-shell-navigation.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import {
  cancelControlUiPaletteOpen,
  notifyControlUiPaletteOpen,
} from "@ui/app/interaction-timing.ts";
import { lazyShellEvent, type LazyShellEvent } from "@ui/app/lazy-shell-action.ts";
import {
  COMMAND_PALETTE_OPEN_EVENT,
  commandPaletteOpenAttachments,
  isCommandPaletteShortcut,
  type CommandPaletteElement,
  type CommandPaletteInputHandoff,
  type CommandPaletteInputSnapshot,
  type CommandPaletteMode,
  type CommandPaletteOpenInput,
  type CommandPaletteTargetDetail,
} from "@ui/components/command-palette-contract.ts";
import {
  CommandPaletteModes,
  keepPaletteReturnNative,
  paletteDraftShape,
} from "@ui/components/command-palette-mode.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { showToast } from "@ui/lib/toast.ts";
import { uploadsDisabledMessage, uploadsEnabled } from "@ui/lib/uploads.ts";
import { currentDestroyRef } from "../../../core/state/current-destroy-ref";

type CommandPaletteShellHost = {
  readonly context?: Pick<ApplicationContext, "gateway"> &
    Partial<Pick<ApplicationContext, "config">>;
  readonly elements: { commandPalette?: CommandPaletteElement };
  readonly commandPaletteTarget?: CommandPaletteTargetDetail;
  readonly shellNavigation: Pick<ShellNavigationCapability, "chatNavigationOptions" | "navigate">;
};

type CommandPaletteShellActions = {
  request(event: LazyShellEvent): void;
  clear(event: LazyShellEvent): void;
  cancel(): void;
  pending(): boolean;
};

/** The dialog around the loading palette. It hands its return focus over to the palette. */
type ReturnFocusDialog = HTMLElement & {
  setReturnFocusTarget?(target: HTMLElement | null): void;
};

/**
 * Replaces ui/src/app/app-shell-command-palette-loading.ts. Opens, closes and toggles the command
 * palette, and keeps what is typed until the palette's own code has loaded.
 */
export class ShellCommandPaletteOwner {
  readonly loading: CommandPaletteLoadingState;
  #scope: ReturnType<typeof gatewayPresentationScope> | undefined;
  readonly #host: CommandPaletteShellHost;
  readonly #actions: CommandPaletteShellActions;

  constructor(host: CommandPaletteShellHost, actions: CommandPaletteShellActions) {
    this.#host = host;
    this.#actions = actions;
    this.loading = createCommandPaletteLoading(host);
  }

  readonly open = (event?: Event): void => {
    this.synchronizeScope();
    this.loading.stage(commandPaletteOpenAttachments(event));
    if (!this.loading.active() && this.loading.hasDraft()) {
      this.loading.begin();
    }
    const palette = this.#host.elements.commandPalette;
    const descriptor = lazyShellEvent(COMMAND_PALETTE_OPEN_EVENT);
    if (palette?.isConnected) {
      this.loading.handoff(() => {
        if (this.loading.active()) {
          const take = this.loading.captureHandoff();
          palette.openPalette(() => {
            this.synchronizeScope();
            return take();
          });
        } else {
          palette.openPalette();
        }
        this.#actions.clear(descriptor);
      });
      return;
    }
    notifyControlUiPaletteOpen();
    this.loading.begin();
    this.#actions.request(descriptor);
  };

  closePending(): void {
    cancelControlUiPaletteOpen();
    this.#actions.cancel();
  }

  /** A draft belongs to the gateway it was typed for. */
  synchronizeScope(): void {
    const gateway = this.#host.context?.gateway;
    const scope = gateway ? gatewayPresentationScope(gateway) : undefined;
    if (this.#scope && this.#scope !== scope) {
      this.loading.clear();
      this.closePending();
    }
    this.#scope = scope;
  }

  toggle(): void {
    if (this.loading.active() || this.#actions.pending()) {
      this.closePending();
    } else if (this.loading.hasDraft()) {
      this.open();
    } else if (this.#host.elements.commandPalette?.isConnected) {
      this.#host.elements.commandPalette.togglePalette();
    } else {
      this.open();
    }
  }

  handleSlashCommand(command: string): void {
    const { commandPaletteTarget, shellNavigation } = this.#host;
    if (commandPaletteTarget?.owner.isConnected && commandPaletteTarget.onSlashCommand) {
      commandPaletteTarget.onSlashCommand(command);
      return;
    }
    const navigation = shellNavigation.chatNavigationOptions("chat");
    const search = new URLSearchParams(navigation?.search ?? "");
    search.set("draft", command.endsWith(" ") ? command : `${command} `);
    shellNavigation.navigate("chat", { ...navigation, search: `?${search.toString()}` });
  }

  handlePendingShortcut(event: KeyboardEvent): boolean {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      (!this.loading.active() && !this.loading.hasDraft()) ||
      !isCommandPaletteShortcut(event)
    ) {
      return false;
    }
    event.preventDefault();
    if (!event.repeat) {
      this.toggle();
    }
    return true;
  }
}

type Presentation = {
  readonly mode: CommandPaletteMode;
  readonly draft?: CommandPaletteInputSnapshot;
  /** Set, possibly to null, while the loading palette is open. */
  readonly returnFocus?: HTMLElement | null;
  readonly submitRequested: boolean;
};

function createCommandPaletteLoading(host: Pick<CommandPaletteShellHost, "context">) {
  // The signal mirrors `current`: handlers read their own writes, views track the signal.
  let current: Presentation = { mode: "search", submitRequested: false };
  const shown = signal(current);
  const publish = (next: Presentation) => {
    current = next;
    shown.set(next);
  };
  const active = () => current.returnFocus !== undefined;
  let attachmentFiles: File[] = [];
  let staged: ChatAttachment[] = [];
  let mentionTrigger: number | undefined;
  let input: HTMLTextAreaElement | undefined;
  let composing = false;
  let pendingHandoff: (() => void) | undefined;
  let compositionFrame: number | undefined;
  let handoffPending = false;
  let generation = 0;
  const modes = new CommandPaletteModes({
    draft: () => paletteDraftShape(snapshot()?.value ?? "", hasFiles()),
    locked: () => composing || current.submitRequested,
    switched: () => publish({ ...current, mode: modes.current }),
  });

  function hasFiles(): boolean {
    return attachmentFiles.length > 0 || staged.length > 0;
  }
  function cancelCompositionFrame(): void {
    if (compositionFrame !== undefined) {
      cancelAnimationFrame(compositionFrame);
      compositionFrame = undefined;
    }
  }
  function reset(): void {
    current = { mode: "search", submitRequested: false };
    generation += 1;
    handoffPending = false;
    cancelCompositionFrame();
    pendingHandoff = undefined;
    composing = false;
    input = undefined;
    attachmentFiles = [];
    staged = [];
    mentionTrigger = undefined;
    modes.open();
    current = { ...current, mode: modes.current };
  }
  currentDestroyRef()?.onDestroy(reset);

  function snapshot(): CommandPaletteInputSnapshot | undefined {
    return input
      ? {
          value: input.value,
          selectionStart: input.selectionStart,
          selectionEnd: input.selectionEnd,
          selectionDirection: input.selectionDirection,
        }
      : current.draft;
  }
  function returnFocusDialog(element: HTMLElement | undefined): ReturnFocusDialog | null {
    return element?.closest<ReturnFocusDialog>("openclaw-modal-dialog") ?? null;
  }
  /** Text dropped on the input is left to the browser. */
  function nativeTextDrop(event: DragEvent): boolean {
    return (
      active() &&
      event.target === input &&
      !current.submitRequested &&
      !Array.from(event.dataTransfer?.types ?? []).includes("Files")
    );
  }
  function attach(files: Iterable<File>): void {
    if (!uploadsEnabled(host.context?.config)) {
      showToast({ severity: "error", message: uploadsDisabledMessage() });
      return;
    }
    attachmentFiles.push(...files);
    modes.follow(true);
    publish({ ...current, mode: modes.current });
  }
  function take(): CommandPaletteOpenInput | undefined {
    if (!active()) {
      return undefined;
    }
    const draft: CommandPaletteInputSnapshot = snapshot() ?? {
      value: "",
      selectionStart: 0,
      selectionEnd: 0,
      selectionDirection: "none",
    };
    const { returnFocus, submitRequested } = current;
    const mode = modes.handoffMode;
    const files = attachmentFiles;
    const attachments = staged;
    const trigger = mentionTrigger;
    returnFocusDialog(input)?.setReturnFocusTarget?.(null);
    loading.clear();
    return {
      ...draft,
      mode,
      returnFocus,
      ...(submitRequested ? { submitRequested: true as const } : {}),
      ...(files.length ? { attachmentFiles: files } : {}),
      ...(attachments.length ? { attachments } : {}),
      ...(trigger !== undefined ? { mentionTrigger: trigger } : {}),
    };
  }

  const loading = {
    /** Whether the stand-in for the palette is open. */
    active: () => {
      shown();
      return active();
    },
    value: () => {
      shown();
      return current.draft?.value ?? "";
    },
    mode: () => {
      shown();
      return current.mode;
    },
    setMode(mode: CommandPaletteMode): void {
      if (composing || current.submitRequested) {
        return;
      }
      mentionTrigger = undefined;
      modes.choose(mode);
      input?.focus({ preventScroll: true });
    },
    hasAttachments: () => {
      shown();
      return hasFiles();
    },
    hasDraft: () => Boolean(loading.value()) || loading.hasAttachments(),
    submitRequested: () => {
      shown();
      return current.submitRequested;
    },
    waitingForComposition: () => handoffPending,
    begin(): void {
      if (!active()) {
        modes.open();
      }
      publish({
        ...current,
        mode: modes.current,
        returnFocus: active()
          ? current.returnFocus
          : document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null,
      });
    },
    captureInput(_value?: string, event?: InputEvent): void {
      if (!active() || !input) {
        return;
      }
      if (
        current.mode === "compose" &&
        !composing &&
        !event?.isComposing &&
        event?.inputType === "insertText" &&
        event.data?.includes("@")
      ) {
        mentionTrigger = input.selectionStart - event.data.length + event.data.lastIndexOf("@");
      } else if (mentionTrigger !== undefined) {
        const end = mentionTrigger + 1;
        if (
          event?.inputType === "insertFromPaste" ||
          event?.inputType === "insertFromDrop" ||
          current.draft?.value.slice(0, end) !== input.value.slice(0, end)
        ) {
          mentionTrigger = undefined;
        }
      }
      publish({ ...current, draft: snapshot() });
      modes.follow();
    },
    inputRef(element: Element | undefined, previous?: HTMLTextAreaElement): void {
      if (previous && previous !== input) {
        return;
      }
      if (active() && input && input !== element) {
        publish({ ...current, draft: snapshot() });
      }
      if (!(element instanceof HTMLTextAreaElement)) {
        input = undefined;
        return;
      }
      if (!active()) {
        return;
      }
      input = element;
      const draft = current.draft;
      returnFocusDialog(element)?.setReturnFocusTarget?.(current.returnFocus ?? null);
      if (draft && !composing) {
        element.setSelectionRange(
          draft.selectionStart,
          draft.selectionEnd,
          draft.selectionDirection,
        );
      }
    },
    handleCompositionStart(): void {
      if (!active()) {
        return;
      }
      composing = true;
      mentionTrigger = undefined;
      cancelCompositionFrame();
    },
    handleCompositionEnd(): void {
      if (!active()) {
        return;
      }
      composing = false;
      cancelCompositionFrame();
      compositionFrame = requestAnimationFrame(() => {
        compositionFrame = undefined;
        modes.follow();
        const handoff = pendingHandoff;
        pendingHandoff = undefined;
        handoff?.();
      });
    },
    handlePaste(event: ClipboardEvent): void {
      if (!active() || current.submitRequested) {
        return;
      }
      const files = Array.from(event.clipboardData?.items ?? [], (item) => item.getAsFile()).filter(
        (file): file is File => file !== null && file.type.startsWith("image/"),
      );
      if (files.length) {
        event.preventDefault();
        attach(files);
      }
    },
    handleDragOver(event: DragEvent): void {
      if (nativeTextDrop(event)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect =
          active() &&
          !current.submitRequested &&
          uploadsEnabled(host.context?.config) &&
          Array.from(event.dataTransfer.types).includes("Files")
            ? "copy"
            : "none";
      }
    },
    handleDrop(event: DragEvent): void {
      if (nativeTextDrop(event)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (active() && !current.submitRequested && event.dataTransfer?.files.length) {
        attach(event.dataTransfer.files);
      }
    },
    handleKeydown(event: KeyboardEvent): void {
      if (keepPaletteReturnNative(event, current.mode)) {
        return;
      }
      if (composing || event.isComposing || event.keyCode === 229) {
        event.stopPropagation();
        return;
      }
      if (
        event.target === input &&
        event.key === "Tab" &&
        !event.shiftKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          loading.setMode(current.mode === "search" ? "compose" : "search");
        }
        return;
      }
      if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        if (
          !event.repeat &&
          (current.draft?.value.trim() || hasFiles()) &&
          matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.modifiedEnter, event)
        ) {
          publish({ ...current, submitRequested: true });
        }
      }
    },
    stage(attachments: readonly ChatAttachment[]): void {
      if (attachments.length) {
        staged.push(...attachments);
        modes.follow(true);
        publish({ ...current, mode: modes.current });
      }
    },
    /** Waits until an input method has finished the text it is composing. */
    handoff(open: () => void): void {
      if (composing || compositionFrame !== undefined) {
        handoffPending = true;
        pendingHandoff = open;
      } else {
        open();
      }
    },
    captureHandoff(): CommandPaletteInputHandoff {
      const captured = generation;
      return () => (captured === generation ? take() : undefined);
    },
    /** Closes the stand-in. A message in progress is kept for the next time. */
    dismiss(): void {
      if (!active()) {
        return;
      }
      const draft = current.mode === "compose" || hasFiles() ? snapshot() : undefined;
      const files = attachmentFiles;
      const attachments = staged;
      reset();
      attachmentFiles = files;
      staged = attachments;
      publish({ ...current, draft });
    },
    clear(): void {
      reset();
      shown.set(current);
    },
  };
  return loading;
}

export type CommandPaletteLoadingState = ReturnType<typeof createCommandPaletteLoading>;

import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type { ConfigUiHints } from "@ui/api/types.ts";
import { isSecretConfigField } from "@ui/lib/config-form-utils.ts";
import type {
  ConfigSecretFields,
  StoredSecretSources,
} from "@ui/lib/config/config-secret-fields.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";

const SAVED_VISIBLE_MS = 2500;

type ConfigPath = Array<string | number>;

interface SecretFieldSource {
  readonly path: ConfigPath;
  readonly hints: ConfigUiHints;
  readonly secretFields: ConfigSecretFields | undefined;
  /** The gateway keeps a secret here and does not send it. */
  readonly stored: boolean;
  /** The value points to a secret somewhere else. */
  readonly reference: boolean;
  readonly label: string;
}

/**
 * What someone types into a secret field stays out of the draft of the page until they save this one
 * field. The text lives in ConfigSecretFields and survives leaving the page. Create it in an
 * injection context.
 */
export class SecretFieldHold {
  private readonly revision = signal(0);
  private readonly isSaving = signal(false);
  private readonly isSaved = signal(false);
  private readonly showsTyped = signal(false);
  private failure = "";
  private savedTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly destroyRef = inject(DestroyRef);

  readonly saving = this.isSaving.asReadonly();
  readonly saved = this.isSaved.asReadonly();

  readonly active = computed(() => {
    const { hints, path, secretFields, stored } = this.read();
    return secretFields !== undefined && (stored || isSecretConfigField(path, hints));
  });
  /** False for a secret that comes from the environment, a file or a reference. */
  readonly writable = computed(() => {
    this.revision();
    const { path, reference, secretFields, stored } = this.read();
    return !reference && (!stored || secretFields?.source(path).kind === "literal");
  });
  /** The unsaved text, or undefined when nobody has typed anything. */
  readonly text = computed(() => {
    this.revision();
    const { path, secretFields } = this.read();
    // Reading may drop the drafts of another gateway, and tell everyone.
    return this.active() && this.writable() ? untracked(() => secretFields?.read(path)) : undefined;
  });
  readonly revealed = computed(() => this.text() !== undefined && this.showsTyped());

  constructor(private readonly read: () => SecretFieldSource) {
    const secretFields = computed(() => read().secretFields);
    effect((onCleanup) => {
      const stop = secretFields()?.subscribe(() =>
        untracked(() => this.revision.update((value) => value + 1)),
      );
      if (stop) onCleanup(stop);
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.savedTimer));
  }

  /** Why the last save failed. */
  error(): string {
    return this.failure;
  }

  toggleRevealed(): void {
    this.showsTyped.update((value) => !value);
  }

  edit(next: string, stored: string): void {
    const { label, path, secretFields } = this.read();
    this.failure = "";
    if (this.text() === undefined) this.showsTyped.set(false);
    clearTimeout(this.savedTimer);
    this.isSaved.set(false);
    if (next === stored) secretFields?.release(path);
    else secretFields?.hold(path, next, label);
  }

  cancel(): void {
    const { path, secretFields } = this.read();
    this.failure = "";
    secretFields?.release(path);
  }

  async save(value: unknown): Promise<boolean> {
    const { path, secretFields } = this.read();
    if (!secretFields || this.isSaving()) return false;
    this.failure = "";
    this.isSaving.set(true);
    const result = await secretFields
      .save(path, value)
      .catch((cause: unknown) => ({ ok: false as const, error: formatUiError(cause) }));
    this.isSaving.set(false);
    if (!result.ok) {
      this.failure = result.error;
      return false;
    }
    secretFields.release(path);
    if (this.destroyRef.destroyed) return true;
    this.isSaved.set(true);
    clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => this.isSaved.set(false), SAVED_VISIBLE_MS);
    return true;
  }

  /** Enter saves and Escape cancels, unless an input method uses the key. */
  handleKey(
    event: KeyboardEvent,
    actions: { multiline: boolean; save: () => void; cancel: () => void },
  ): boolean {
    if (this.text() === undefined || (event.key !== "Enter" && event.key !== "Escape"))
      return false;
    if (isComposingKeyboardEvent(event)) return false;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      actions.cancel();
    } else if (!actions.multiline && !this.isSaving()) {
      event.preventDefault();
      actions.save();
    }
    return true;
  }
}

/** Where a stored secret comes from, and whether typing may replace it. */
export function storedSecretState(
  hold: SecretFieldHold,
  field: {
    stored: boolean;
    path: ConfigPath;
    secretFields: StoredSecretSources | undefined;
    replaceStoredSecrets: StoredSecretSources | undefined;
  },
): { readonly envVar: string | null; readonly replaceable: boolean } {
  const source = field.stored
    ? (field.secretFields ?? field.replaceStoredSecrets)?.source(field.path)
    : undefined;
  return {
    envVar: source?.kind === "environment" ? source.name : null,
    replaceable:
      field.stored &&
      (hold.active()
        ? hold.writable()
        : field.replaceStoredSecrets !== undefined && source?.kind === "literal"),
  };
}

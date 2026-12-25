import { signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";

/** One edit of the text of a goal: what the dialog shows and does. */
export class GoalEdit {
  private readonly submitting = signal(false);
  private readonly failed = signal<GoalEditFailure | undefined>(undefined);
  readonly pending = this.submitting.asReadonly();
  readonly failure = this.failed.asReadonly();

  constructor(
    readonly objective: string,
    /** Resolves to null when it was saved, or to the reason why not. */
    private readonly save: (objective: string) => Promise<string | null>,
  ) {}

  /** Resolves to true when the goal was saved. */
  async submit(objective: string): Promise<boolean> {
    if (this.submitting() || !this.changes(objective)) {
      return false;
    }
    this.submitting.set(true);
    this.failed.set(undefined);
    try {
      const message = await this.save(objective);
      this.failed.set(message === null ? undefined : { message, invalid: true });
      return message === null;
    } catch (error) {
      this.failed.set({ message: formatUiError(error), invalid: false });
      return false;
    } finally {
      this.submitting.set(false);
    }
  }

  changes(objective: string): boolean {
    return objective.trim() !== "" && objective !== this.objective;
  }
}

export type GoalEditFailure = {
  readonly message: string;
  /** The text was refused. Otherwise it could not be sent. */
  readonly invalid: boolean;
};

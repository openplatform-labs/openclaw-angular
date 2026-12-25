import { configValuesEqual } from "@ui/components/config-form.constraints.ts";

/** Gives equal rows of successive arrays the same key, so that a removal keeps the other rows. */
export class ConfigArrayIdentity {
  private readonly identities = new WeakMap<unknown[], readonly symbol[]>();
  private previous: unknown[] = [];

  read(value: unknown[]): readonly symbol[] {
    const existing = this.identities.get(value);
    if (existing?.length === value.length) {
      this.previous = value;
      return existing;
    }
    const { previous } = this;
    const previousKeys = this.identities.get(previous) ?? [];
    const remaining = new Set(
      previous.flatMap((entry, index) => (configValuesEqual(entry, value[index]) ? [] : [index])),
    );
    const keys = value.map((entry, index) => {
      const match = configValuesEqual(entry, previous[index])
        ? index
        : [...remaining].find((candidate) => configValuesEqual(entry, previous[candidate]));
      if (match === undefined) return Symbol("array-row");
      remaining.delete(match);
      return previousKeys[match] ?? Symbol("array-row");
    });
    this.identities.set(value, keys);
    this.previous = value;
    return keys;
  }

  /** Sends an array whose keys are known. Forgets them when it is refused. */
  patch(
    value: unknown[],
    keys: readonly symbol[],
    onPatch: (value: unknown[]) => boolean | void,
  ): boolean {
    const { previous } = this;
    this.identities.set(value, keys);
    if (onPatch(value) !== false) return true;
    this.identities.delete(value);
    this.previous = previous;
    return false;
  }
}

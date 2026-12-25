/**
 * Where the focus goes after a row was removed: the next row, the one before it, or the button that
 * adds one.
 */
export class CollectionFocus<Key> {
  private readonly buttons = new Map<Key, HTMLButtonElement>();

  constructor(
    private readonly keys: () => readonly Key[],
    private readonly addButton: () => HTMLButtonElement | undefined,
  ) {}

  register(key: Key, button: HTMLButtonElement): () => void {
    this.buttons.set(key, button);
    return () => {
      if (this.buttons.get(key) === button) this.buttons.delete(key);
    };
  }

  /** Ask before the removal. */
  destinations(key: Key): () => HTMLButtonElement | undefined {
    const keys = this.keys();
    const index = keys.indexOf(key);
    const rows = [keys[index + 1], keys[index - 1]].map((row) =>
      row === undefined ? undefined : this.buttons.get(row),
    );
    return () =>
      [...rows, this.addButton()].find((button) => button?.isConnected && !button.disabled);
  }
}

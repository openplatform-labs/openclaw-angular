/** The parts of the original test support that the specs here use. Its `lobster-pet.tsx` is ours. */
declare module "@ui/components/lobster-pet.test-support.ts" {
  import type { LobsterPetMode, LobsterPetProps } from "@ui/components/lobster-pet-contract.ts";

  type Writable<T> = { -readonly [Name in keyof T]: T[Name] };
  export type LobsterPetElement = HTMLElement &
    Writable<LobsterPetProps> & { readonly updateComplete: Promise<boolean> };

  /** A pet in a composer of 720 px, attached to the page. */
  export function createPet(seed: number, mode?: LobsterPetMode): LobsterPetElement;
  export function spritePresent(element: LobsterPetElement): boolean;
  export function arrive(element: LobsterPetElement): Promise<void>;
}

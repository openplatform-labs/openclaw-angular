/** Tests of ui/src modules, which a spec imports to run them against the substitutes. */
declare module "@ui/components/desktop/*.test.ts";

/** Fixtures of those tests. They have no generated declarations. */
declare module "@ui/components/desktop/desktop-mobile-keyboard.test-support.ts" {
  import type { DesktopConnectionHandle } from "@ui/components/desktop/desktop-client.ts";
  export class TestConnection implements DesktopConnectionHandle {
    readonly events: string[];
    disconnect(): void;
    disableInput(): void;
    setPresented(): boolean;
    sendBackspace(): void;
    sendKeyboardEvent(event: KeyboardEvent): void;
    sendText(text: string): void;
    setSizingMode(): void;
  }
}

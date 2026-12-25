import { type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { settle } from "./header-fixture";

/** One component in the document, with inputs that the test can change. Test support only. */
export async function mountPart(component: Type<unknown>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(component);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const update = async (next: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(next)) {
      fixture.componentRef.setInput(name, value);
    }
    await settle(fixture);
  };
  await update(inputs);
  const query = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  return {
    fixture,
    root,
    update,
    query,
    settle: () => settle(fixture),
    need<T extends HTMLElement>(selector: string): T {
      const found = query<T>(selector);
      if (!found) {
        throw new Error(`No ${selector} in ${root.innerHTML}`);
      }
      return found;
    },
    text: (selector: string) => query(selector)?.textContent?.trim().replaceAll(/\s+/gu, " "),
  };
}

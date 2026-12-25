import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { MiddleTruncated, splitEnd, splitTail } from "./middle-truncated";

@Component({
  imports: [MiddleTruncated],
  template: `<app-middle-truncated [head]="parts().head" [tail]="parts().tail" />`,
})
class Host {
  readonly parts = signal(splitTail("/home/my folder/main.ts"));
}

beforeAll(() => {
  vi.stubGlobal("CSS", { ...globalThis.CSS, escape: (text: string) => text });
});

afterAll(() => vi.unstubAllGlobals());

describe("middle truncation", () => {
  it.each([
    ["node:studio-display-amber", "node:studio-d", "isplay-amber"],
    ["short", "", "short"],
    ["Studio 👩‍🚀calibration", "Studio ", "👩‍🚀calibration"],
    ["جهاز workstation12345", "جهاز workstation12345", ""],
    ["studio-display-جهاز", "studio-display-جهاز", ""],
    ["report-مبيعات-quarterly-final", "report-مبيعات-qua", "rterly-final"],
  ])("splits %s without breaking a character or right-to-left text", (value, head, tail) => {
    expect(splitEnd(value)).toEqual({ head, tail });
  });

  it.each([
    ["/home/user/main.ts", 1, "/home/user/", "main.ts"],
    ["/home/user/main.ts", 2, "/home/", "user/main.ts"],
    ["/home/user/", 1, "/home/", "user/"],
    ["/home", 1, "", "/home"],
    ["main.ts", 1, "", "main.ts"],
  ])("splits the path %s before its last %i parts", (value, segments, head, tail) => {
    expect(splitTail(value, segments)).toEqual({ head, tail });
  });

  it("speaks and offers the whole text, in both directions", () => {
    const fixture = TestBed.createComponent(Host);
    TestBed.tick();
    const element = (fixture.nativeElement as HTMLElement).querySelector("app-middle-truncated")!;
    expect(element.textContent.trim()).toBe("/home/my folder/main.ts");
    expect(element.getAttribute("title")).toBe("/home/my folder/main.ts");
    expect(element.getAttribute("dir")).toBe("ltr");
    expect(element.getAttribute("data-text")?.replaceAll("\u00ad", "")).toBe(
      "/home/my\u00a0folder/main.ts",
    );

    fixture.componentInstance.parts.set(splitTail("/مجلد/ملف.ts"));
    TestBed.tick();
    expect(element.getAttribute("dir")).toBe("auto");
    expect(element.getAttribute("aria-label")).toBe("/مجلد/ملف.ts");
    expect(element.hasAttribute("data-text")).toBe(false);
    expect(element.querySelector(".tail")?.textContent).toBe("ملف.ts");
  });
});

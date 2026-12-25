import { computed } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { holdArchive } from "@ui/components/session-archive-hold.ts";
import { describe, expect, it, vi } from "vitest";
import { HeldArchives } from "./held-archives";

describe("HeldArchives", () => {
  it("follows a held archive and takes it back", () => {
    const held = TestBed.inject(HeldArchives);
    const shown = computed(() => held.isHeld("agent:main:notes"));
    expect(shown()).toBe(false);
    const settle = vi.fn();
    const release = holdArchive({ keys: ["agent:main:notes", "agent:main:child"], settle });
    expect(shown()).toBe(true);
    held.undo("agent:main:other");
    expect(settle).not.toHaveBeenCalled();
    held.undo("agent:main:child");
    expect(settle).toHaveBeenCalledExactlyOnceWith(false);
    release();
    expect(shown()).toBe(false);
  });
});

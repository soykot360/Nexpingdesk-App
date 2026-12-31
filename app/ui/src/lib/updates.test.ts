import { expect, test } from "vitest";
import { parseNotes } from "./updates";

test("changelog notes become plain blocks", () => {
  expect(parseNotes("Intro.\n\n### Added\n\n- **One** that\n  wraps.\n- `Two`, see [docs](https://x.y).\n\n### Fixed\n- <b>Three</b>\n")).toEqual([
    { kind: "text", text: "Intro." },
    { kind: "heading", text: "Added" },
    { kind: "list", items: ["One that wraps.", "Two, see docs."] },
    { kind: "heading", text: "Fixed" },
    { kind: "list", items: ["<b>Three</b>"] },
  ]);
  expect(parseNotes("")).toEqual([]);
});

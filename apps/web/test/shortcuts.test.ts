import { expect, it } from "vitest";
import { dispatchKeyboardShortcut, resolveKeyboardShortcut } from "../src/shortcuts.js";

it("maps Space, H, R, and Escape to spectator HUD actions and ignores typing inside inputs", () => {
  expect(resolveKeyboardShortcut({ key: " " })).toBe("toggle_auto_director");
  expect(resolveKeyboardShortcut({ key: "h" })).toBe("toggle_highlights");
  expect(resolveKeyboardShortcut({ key: "H" })).toBe("toggle_highlights");
  expect(resolveKeyboardShortcut({ key: "r" })).toBe("reset_camera");
  expect(resolveKeyboardShortcut({ key: "Escape" })).toBe("escape_dismiss");

  expect(resolveKeyboardShortcut({ key: " ", targetTagName: "TEXTAREA" })).toBeNull();
  expect(resolveKeyboardShortcut({ key: "h", targetTagName: "INPUT" })).toBeNull();
  expect(resolveKeyboardShortcut({ key: "r", metaKey: true })).toBeNull();
  expect(resolveKeyboardShortcut({ key: "Escape", targetTagName: "TEXTAREA" })).toBe("escape_dismiss");
});

it("dispatches matched keyboard shortcuts to the registered handler callbacks", () => {
  const fired: string[] = [];
  const handlers = {
    onToggleAutoDirector: () => fired.push("auto"),
    onToggleHighlights: () => fired.push("highlights"),
    onEscapeDismiss: () => fired.push("esc"),
    onResetCamera: () => fired.push("reset"),
  };

  dispatchKeyboardShortcut({ key: " " }, handlers);
  dispatchKeyboardShortcut({ key: "H" }, handlers);
  dispatchKeyboardShortcut({ key: "r" }, handlers);
  dispatchKeyboardShortcut({ key: "Escape" }, handlers);
  dispatchKeyboardShortcut({ key: "x" }, handlers);

  expect(fired).toEqual(["auto", "highlights", "reset", "esc"]);
});

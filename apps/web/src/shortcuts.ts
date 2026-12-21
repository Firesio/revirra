export type ShortcutAction =
  | "toggle_auto_director"
  | "toggle_highlights"
  | "escape_dismiss"
  | "reset_camera";

export interface ShortcutEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly targetTagName?: string;
  readonly isContentEditable?: boolean;
}

const INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function resolveKeyboardShortcut(event: ShortcutEventLike): ShortcutAction | null {
  if (event.ctrlKey === true || event.metaKey === true || event.altKey === true) {
    return null;
  }
  const tag = (event.targetTagName ?? "").toUpperCase();
  if (event.key === "Escape") {
    return "escape_dismiss";
  }
  if (event.isContentEditable === true || INPUT_TAGS.has(tag)) {
    return null;
  }
  if (event.key === " ") {
    return "toggle_auto_director";
  }
  const lower = event.key.toLowerCase();
  if (lower === "h") {
    return "toggle_highlights";
  }
  if (lower === "r") {
    return "reset_camera";
  }
  return null;
}

export interface ShortcutHandlers {
  readonly onToggleAutoDirector: () => void;
  readonly onToggleHighlights: () => void;
  readonly onEscapeDismiss: () => void;
  readonly onResetCamera: () => void;
}

export function dispatchKeyboardShortcut(
  event: ShortcutEventLike,
  handlers: ShortcutHandlers,
): ShortcutAction | null {
  const action = resolveKeyboardShortcut(event);
  if (action === "toggle_auto_director") handlers.onToggleAutoDirector();
  else if (action === "toggle_highlights") handlers.onToggleHighlights();
  else if (action === "escape_dismiss") handlers.onEscapeDismiss();
  else if (action === "reset_camera") handlers.onResetCamera();
  return action;
}

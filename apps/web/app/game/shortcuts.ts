export type ShortcutAction =
  | "toggle_auto_director"
  | "toggle_highlights"
  | "escape_dismiss"
  | "reset_camera"
  | "pan_up"
  | "pan_down"
  | "pan_left"
  | "pan_right";

export interface ShortcutEventLike {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly targetTagName?: string;
  readonly isContentEditable?: boolean;
  /** A dialog or a popover is open: it keeps the keys to itself. */
  readonly inDialog?: boolean;
}

const INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function resolveKeyboardShortcut(event: ShortcutEventLike): ShortcutAction | null {
  if (event.inDialog === true || event.ctrlKey === true || event.metaKey === true || event.altKey === true) {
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
  if (lower === "h") return "toggle_highlights";
  if (lower === "r" || event.key === "0") return "reset_camera";
  if (lower === "w" || event.key === "ArrowUp") return "pan_up";
  if (lower === "s" || event.key === "ArrowDown") return "pan_down";
  if (lower === "a" || event.key === "ArrowLeft") return "pan_left";
  if (lower === "d" || event.key === "ArrowRight") return "pan_right";
  return null;
}

export interface ShortcutHandlers {
  readonly onToggleAutoDirector: () => void;
  readonly onToggleHighlights: () => void;
  readonly onEscapeDismiss: () => void;
  readonly onResetCamera: () => void;
  readonly onPan: (dxScreen: number, dyScreen: number) => void;
}

const KEYBOARD_PAN_STEP_PX = 96;

export function dispatchKeyboardShortcut(
  event: ShortcutEventLike,
  handlers: ShortcutHandlers,
): ShortcutAction | null {
  const action = resolveKeyboardShortcut(event);
  if (action === "toggle_auto_director") handlers.onToggleAutoDirector();
  else if (action === "toggle_highlights") handlers.onToggleHighlights();
  else if (action === "escape_dismiss") handlers.onEscapeDismiss();
  else if (action === "reset_camera") handlers.onResetCamera();
  else if (action === "pan_up") handlers.onPan(0, KEYBOARD_PAN_STEP_PX);
  else if (action === "pan_down") handlers.onPan(0, -KEYBOARD_PAN_STEP_PX);
  else if (action === "pan_left") handlers.onPan(KEYBOARD_PAN_STEP_PX, 0);
  else if (action === "pan_right") handlers.onPan(-KEYBOARD_PAN_STEP_PX, 0);
  return action;
}

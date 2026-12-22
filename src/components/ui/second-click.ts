/**
 * Whoever clicks twice closes a window or a menu with the first click. The second click would land
 * on whatever lies behind it, so for a moment second clicks do nothing.
 */
export function dropSecondClick(): void {
  const names = ["mousedown", "mouseup", "click", "dblclick"] as const;
  const since = performance.now();
  const drop = (event: MouseEvent) => {
    // Fingers are not counted by every browser. Nobody aims at something new this quickly.
    const again = event.detail > 1 || (event instanceof PointerEvent && event.pointerType === "touch" && performance.now() - since < 350);
    if (!again) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const name of names) window.addEventListener(name, drop, true);
  setTimeout(() => {
    for (const name of names) window.removeEventListener(name, drop, true);
  }, 600);
}

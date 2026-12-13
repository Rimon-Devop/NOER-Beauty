/**
 * Reference-counted background scroll lock. The menu and the product dialog
 * can both request it; scroll is only released when every owner has unlocked.
 * Applied to <html> so ScrollTrigger's scroll position is preserved.
 */
const owners = new Set<string>();

export function lockScroll(owner: string) {
  owners.add(owner);
  document.documentElement.classList.add("is-scroll-locked");
}

export function unlockScroll(owner: string) {
  owners.delete(owner);
  if (owners.size === 0) document.documentElement.classList.remove("is-scroll-locked");
}

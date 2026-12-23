/** A short tap in the hand, as native buttons give. Not every device can do it. */
export function buzz(milliseconds = 8) {
  navigator.vibrate?.(milliseconds);
}

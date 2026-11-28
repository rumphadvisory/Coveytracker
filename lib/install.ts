// "Add to Home Screen" helpers: which instructions to show for this device. Pure so it can be tested.

export type InstallPlatform = "ios" | "android" | "inapp" | "desktop";

/** Facebook, Instagram, Messenger and similar in-app browsers can't add to the home screen. */
export function isInAppBrowser(ua: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|Snapchat|LinkedInApp/i.test(ua);
}

/** iPadOS reports itself as a Mac; touch points give it away. */
export function platformFor(ua: string, maxTouchPoints = 0): InstallPlatform {
  if (isInAppBrowser(ua)) return "inapp";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export const DISMISS_KEY = "coveytracker:install-dismissed";
export const DISMISS_DAYS = 14;

/** Hidden for two weeks after "Not now". */
export function dismissedRecently(value: string | null, now = Date.now()): boolean {
  const t = value ? Number(value) : NaN;
  return Number.isFinite(t) && now - t < DISMISS_DAYS * 86_400_000;
}

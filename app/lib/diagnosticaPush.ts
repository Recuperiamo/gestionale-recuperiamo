export type SistemaPush = "ios" | "android" | "windows" | "macos" | "altro";
export type BrowserPush = "brave" | "chrome" | "duckduckgo" | "edge" | "firefox" | "safari" | "altro";

export function rilevaDispositivoPush(userAgent: string, platform: string, maxTouchPoints: number, brave: boolean): {
  sistema: SistemaPush;
  browser: BrowserPush;
} {
  const ios = /iPhone|iPad|iPod/i.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  const sistema: SistemaPush = ios ? "ios" : /Android/i.test(userAgent) ? "android" :
    /Windows/i.test(userAgent) ? "windows" : /Macintosh|Mac OS/i.test(userAgent) ? "macos" : "altro";
  const browser: BrowserPush = brave ? "brave" : /DuckDuckGo/i.test(userAgent) ? "duckduckgo" : /Edg(?:e|A|iOS)?\//i.test(userAgent) ? "edge" :
    /Firefox|FxiOS/i.test(userAgent) ? "firefox" : /SamsungBrowser/i.test(userAgent) ? "altro" :
      /Chrome|CriOS/i.test(userAgent) ? "chrome" : /Safari/i.test(userAgent) ? "safari" : "altro";
  return { sistema, browser };
}

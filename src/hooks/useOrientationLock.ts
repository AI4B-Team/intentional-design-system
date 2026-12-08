import { useEffect } from "react";

// `lock` is missing from TypeScript's DOM lib, so describe the subset we use.
type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
};

export function useOrientationLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const so = screen.orientation as LockableOrientation | undefined;
    if (!so?.lock) return;
    so.lock("portrait-primary").catch(() => {
      // Not supported or denied — silent fallback
    });
    return () => {
      so.unlock?.();
    };
  }, [enabled]);
}

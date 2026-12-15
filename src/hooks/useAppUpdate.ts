import { useEffect, useState } from "react";
import type { AppUpdateState } from "../types/electron";

export const RELEASES_URL = "https://github.com/LaurentiusY/WhisperY/releases/latest";

/** The update state kept by the main process, or null until it is known. */
export function useAppUpdate(): AppUpdateState | null {
  const [state, setState] = useState<AppUpdateState | null>(null);

  useEffect(() => {
    let isActive = true;
    const unsubscribe = window.electronAPI?.onUpdateStateChanged?.(setState);
    window.electronAPI?.getUpdateState?.().then((initial) => {
      // A change that arrived in the meantime is newer
      if (isActive) setState((current) => current ?? initial);
    });
    return () => {
      isActive = false;
      unsubscribe?.();
    };
  }, []);

  return state;
}

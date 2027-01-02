import { useEffect, useState } from "react";

// Read the saved JSON. Use the default value if the browser has no copy or the saved text cannot be read.
function readJson(key, fallback) {
  try {
    const stored = window.localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch {
    return fallback;
  }
}

// Keep component state synchronized with browser storage.
export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => readJson(key, initialValue));

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage can be full or disabled (private mode); the app keeps working in memory.
    }
  }, [key, value]);

  return [value, setValue];
}

// Attach React to the HTML entry point and load global styles.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./app/App.jsx";

// An open tab can reference a route chunk from a previous deployment.
window.addEventListener("vite:preloadError", event => {
  try {
    const key = "last-chunk-reload";
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(key)) < 60000) return;
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch { /* Let the route error page offer manual recovery. */ }
});

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

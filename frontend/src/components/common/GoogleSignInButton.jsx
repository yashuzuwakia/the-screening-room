import { useEffect, useEffectEvent, useRef, useState } from "react";
import { requestGoogleChallenge } from "../../services/authApi.js";
import "./GoogleSignInButton.css";

let scriptLoad;

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!scriptLoad) {
    scriptLoad = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else {
          script.remove();
          scriptLoad = undefined;
          reject(new Error("Google sign-in could not load."));
        }
      };
      script.onerror = () => {
        script.remove();
        scriptLoad = undefined;
        reject(new Error("Google sign-in could not load."));
      };
      document.head.appendChild(script);
    });
  }
  return scriptLoad;
}

export default function GoogleSignInButton({ linkAccount = false, onCredential }) {
  const container = useRef(null);
  const password = useRef(null);
  const submitting = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const complete = useEffectEvent(async (credential, nonce, isCurrent) => {
    if (submitting.current || !isCurrent()) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await onCredential({ credential, nonce, password: password.current?.value });
    } catch (failure) {
      if (isCurrent()) setError(failure.message || "Google sign-in failed.");
    } finally {
      submitting.current = false;
      if (isCurrent()) setBusy(false);
    }
  });

  useEffect(() => {
    let cancelled = false;
    const element = container.current;
    requestGoogleChallenge(linkAccount)
      .then(async (challenge) => {
        if (!challenge.enabled || cancelled) return;
        const google = await loadGoogle();
        if (cancelled) return;

        google.initialize({
          client_id: challenge.clientId,
          nonce: challenge.nonce,
          auto_select: false,
          callback: ({ credential }) => {
            if (credential) void complete(credential, challenge.nonce, () => !cancelled);
          },
        });
        google.renderButton(element, {
          type: "standard",
          size: "large",
          text: "continue_with",
          theme: "filled_black",
          shape: "pill",
          logo_alignment: "left",
          width: Math.floor(Math.min(element.clientWidth || 300, 320)),
        });
        setReady(true);
      })
      .catch((failure) => {
        if (!cancelled) setError(failure.message || "Google sign-in could not load.");
      });

    return () => {
      cancelled = true;
      element.replaceChildren();
    };
  }, [attempt, linkAccount]);

  return (
    <div className={ready || error ? "google-sign-in" : undefined}>
      {linkAccount && ready && (
        <label className="login__field">
          <span>Current Screening Room password</span>
          <input ref={password} type="password" autoComplete="current-password" maxLength={128} />
        </label>
      )}
      <div ref={container} className={`google-sign-in__button${busy || error ? " google-sign-in__disabled" : ""}`}
        aria-busy={busy} inert={busy || Boolean(error)} />
      {busy && <p role="status">Checking your Google sign-in…</p>}
      {error && (
        <>
          <p role="alert" className="text-muted">{error}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => {
            setReady(false);
            setError("");
            setAttempt((value) => value + 1);
          }}>Try Google again</button>
        </>
      )}
      {!linkAccount && ready && <p className="google-sign-in__divider text-muted">or use email and password</p>}
    </div>
  );
}

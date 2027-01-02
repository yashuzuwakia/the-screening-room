import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { verifyEmail } from "../../services/authApi.js";
import "../ForgotPassword/ForgotPassword.css";

// Handle the account verification link.
export default function VerifyEmail() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("token");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Exchange the emailed token for verification status.
  async function confirm(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await verifyEmail(token, password);
      setMessage(result.message);
      setPassword("");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container page forgot-password">
      <form className="forgot-password__card" onSubmit={confirm}>
        <h1 className="forgot-password__title">Verify your email</h1>
        {message && <p role="status" className="forgot-password__ok">{message}</p>}
        {!token && <p>Open the link from your email, or sign in to request another.</p>}
        {error && <p role="alert" className="forgot-password__error">{error}</p>}
        {token && !message && (
          <>
            <label className="forgot-password__field">
              Account password
              <input type="password" autoComplete="current-password" required maxLength={128}
                value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Verifying…" : "Verify email"}
            </button>
          </>
        )}
        <Link to="/login" className="forgot-password__back">Back to sign in</Link>
      </form>
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { isApiMode } from "../../services/apiClient.js";
import { requestPasswordReset } from "../../services/authApi.js";
import "./ForgotPassword.css";

// Guide the viewer through requesting a reset email.
export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Send the reset request and surface delivery feedback.
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const result = await requestPasswordReset(email);
      setMessage(result.message);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container page forgot-password">
      <form className="forgot-password__card" onSubmit={submit}>
        <Mail size={24} aria-hidden />
        <h1 className="forgot-password__title">Forgot password?</h1>
        {isApiMode() ? (
          <>
            <label className="forgot-password__field">
              Account email
              <input type="email" autoComplete="email" required value={email}
                onChange={(event) => setEmail(event.target.value)} />
            </label>
            <button className="btn btn--primary" type="submit" disabled={loading}>
              {loading ? "Requesting link…" : "Request reset link"}
            </button>
          </>
        ) : <p>Password recovery is available for online accounts.</p>}
        {message && <p role="status" className="forgot-password__ok">{message}</p>}
        {error && <p role="alert" className="forgot-password__error">{error}</p>}
        <Link to="/login" className="forgot-password__back">Back to sign in</Link>
      </form>
    </div>
  );
}

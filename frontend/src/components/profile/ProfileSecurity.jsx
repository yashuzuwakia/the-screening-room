import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useProfile } from "../../hooks/useProfile";
import { chooseSignInMethod } from "../../services/authApi.js";
import GoogleSignInButton from "../common/GoogleSignInButton";

// Present authentication settings for the current account.
export default function ProfileSecurity() {
  const { googleLinked, hasPassword, mergeUser, saveProfile } = useProfile();
  const navigate = useNavigate();
  const [panel, setPanel] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Switch the active security form.
  const togglePanel = (next) => {
    setError("");
    setPanel((current) => current === next ? null : next);
  };

  // Validate password input before submitting the change.
  const changePassword = async (event) => {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const currentPassword = fields.get("currentPassword");
    const newPassword = fields.get("newPassword");
    if (newPassword !== fields.get("confirmPassword")) {
      setError("The new passwords don’t match.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveProfile({ currentPassword, newPassword });
      navigate("/login", { replace: true, state: { notice: "Password changed. Sign in again to continue." } });
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
    }
  };

  return (
    <section className="profile__settings-card" aria-labelledby="profile-security-heading">
      <h2 className="profile__section-title" id="profile-security-heading"><ShieldCheck size={20} /> Sign-in &amp; security</h2>
      <div className="profile__settings-row">
        <div>
          <strong>{hasPassword && googleLinked ? "Sign-in methods" : "Sign-in method"}</strong>
          <p className="text-muted">{[googleLinked && "Google", hasPassword && "Email and password"].filter(Boolean).join(" · ")}</p>
        </div>
        {hasPassword && googleLinked && (
          <button type="button" className="btn btn--secondary btn--sm" aria-expanded={panel === "google"} onClick={() => togglePanel("google")} disabled={saving}>
            {panel === "google" ? "Cancel" : "Choose one method"}
          </button>
        )}
      </div>
      {panel === "google" && hasPassword && googleLinked && (
        <div className="profile__settings-panel">
          <p>Keep one sign-in method for this profile. Your watchlist and posts stay with it. Confirm the method you want to keep below.</p>
          <strong>Keep Google and remove password sign-in</strong>
          <GoogleSignInButton confirmGoogle onCredential={async (payload) => {
            mergeUser(await chooseSignInMethod({ ...payload, method: "google" }));
            setPanel(null);
          }} />
          <form className="profile-edit__form" onSubmit={async (event) => {
            event.preventDefault();
            const password = new FormData(event.currentTarget).get("password");
            setSaving(true);
            setError("");
            try {
              mergeUser(await chooseSignInMethod({ method: "password", password }));
              setPanel(null);
            } catch (failure) { setError(failure.message); }
            finally { setSaving(false); }
          }}>
            <label className="profile-edit__field">Current password<input name="password" type="password" autoComplete="current-password" required /></label>
            <button className="btn btn--secondary" disabled={saving}>Keep password and remove Google sign-in</button>
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      )}
      {hasPassword && (
        <>
          <div className="profile__settings-row">
            <strong>Password</strong>
            <button type="button" className="btn btn--secondary btn--sm" aria-expanded={panel === "password"} onClick={() => togglePanel("password")} disabled={saving}>
              <KeyRound size={15} /> {panel === "password" ? "Cancel" : "Change password"}
            </button>
          </div>
          {panel === "password" && (
            <form className="profile__settings-panel profile-edit__form" onSubmit={changePassword}>
              <p className="text-muted">After saving, you’ll be asked to sign in again.</p>
              <label className="profile-edit__field">Current password<input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required /></label>
              <label className="profile-edit__field">New password<input name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
              <label className="profile-edit__field">Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
              {error && <p className="profile-edit__feedback profile-edit__feedback--error" role="alert">{error}</p>}
              <div className="profile-edit__actions">
                <Link to="/forgot-password" className="btn btn--ghost btn--sm">Forgot password?</Link>
                <button type="submit" className="btn btn--primary btn--sm" disabled={saving}>{saving ? "Saving…" : "Update password"}</button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}

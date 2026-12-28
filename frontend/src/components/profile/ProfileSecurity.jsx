import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useProfile } from "../../hooks/useProfile";
import { linkGoogleAccount } from "../../services/authApi.js";
import GoogleSignInButton from "../common/GoogleSignInButton";

export default function ProfileSecurity() {
  const { googleLinked, hasPassword, mergeUser, saveProfile } = useProfile();
  const navigate = useNavigate();
  const [panel, setPanel] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const togglePanel = (next) => {
    setError("");
    setPanel((current) => current === next ? null : next);
  };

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
          <strong>Sign-in methods</strong>
          <p className="text-muted">{[googleLinked && "Google", hasPassword && "Email and password"].filter(Boolean).join(" · ")}</p>
        </div>
        {hasPassword && !googleLinked && (
          <button type="button" className="btn btn--secondary btn--sm" aria-expanded={panel === "google"} onClick={() => togglePanel("google")} disabled={saving}>
            {panel === "google" ? "Cancel" : "Connect Google"}
          </button>
        )}
      </div>
      {panel === "google" && hasPassword && !googleLinked && (
        <div className="profile__settings-panel">
          <p className="text-muted">Add Google as a way to sign in to your existing profile.</p>
          <GoogleSignInButton linkAccount onCredential={async (payload) => {
            const result = await linkGoogleAccount(payload);
            mergeUser(result.user);
            setPanel(null);
          }} />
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

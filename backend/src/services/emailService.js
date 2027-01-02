import { config } from "../config.js";

// Check that account email delivery is configured.
export function requireAuthEmail() {
  if (config.authEmailApiKey && config.authEmailFrom) return;
  const error = new Error("Account email is temporarily unavailable. Please try again later.");
  error.status = 503;
  throw error;
}

// Report reset availability without exposing credentials.
export function passwordResetDeliveryStatus() {
  return { emailConfigured: Boolean(config.authEmailApiKey && config.authEmailFrom) };
}

// Send transactional account mail through the configured provider.
export async function sendAuthEmail({ to, subject, text }) {
  requireAuthEmail();
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": config.authEmailApiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: "The Screening Room", email: config.authEmailFrom },
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return;
    console.error("[auth-email] Provider rejected delivery", response.status);
  } catch {
    console.error("[auth-email] Provider request failed");
  }
  const error = new Error("Account email could not be sent. Please try again later.");
  error.status = 503;
  throw error;
}

import { PRIVACY_EMAIL as email } from "../../constants/privacy";

// Explain what the app saves and which details a viewer can choose to share.
export default function Privacy() {
  return (
    <article className="container page" style={{ maxWidth: "52rem", lineHeight: 1.7 }}>
      <h1>Privacy Policy</h1>
      <p>Effective December 28, 2026.</p>
      <p>The Screening Room is a movie discovery and discussion platform. You can browse Discover without an account.</p>

      <h2>Information we use</h2>
      <ul>
        <li><strong>Account.</strong> We keep your email address, display name, account timestamps and verification status, and a password hash if you use a password. We use those details to manage your account. We store hashes and expiration times for email verification and password reset tokens.</li>
        <li><strong>Google sign-in.</strong> When you choose to sign in or link an account with Google, we receive a sign-in credential and use Google’s account identifier, email, email verification status, and available name to establish your identity. We store the linked Google account identifier so you can sign in again. For new accounts, we use the email and available name to set up your profile. We request basic identity information and do not request access to Gmail messages, Drive files, or contacts.</li>
        <li><strong>Movie activity.</strong> We store your watch region, optional avatar, watchlist, ratings and reviews, and synced titles you pass on or mark as watched. We use those details to remember your selections and support recommendations. For signed-in users, we can save recommendation preferences and results, including mood, genres, services, runtime, and basic performance data.</li>
        <li><strong>Community.</strong> We store posts, replies, images, and likes you submit. Other viewers can see community contributions and the display name and avatar used alongside them. Anyone with a direct link can view uploaded avatars and community images.</li>
        <li><strong>The Spotlight.</strong> Published articles, comments and their authors’ display names are public. We store likes, bookmarks and poll choices with your account. Readers see aggregate likes and poll results. Bookmarks are private.</li>
      </ul>

      <h2>Library sharing</h2>
      <p>We save the latest round per theme, personal bests and completion counts. Earlier weekly quizzes remain private and count toward badges. Quiz scores do not affect recommendations. You can display earned badges on shared lists and playlists from Profile. Badges are hidden by default.</p>
      <p>Watch history is private by default. Anyone with a link you create can see its title, selected movies and, only if enabled, ratings. A snapshot stays unchanged until you revoke the link or delete your account. Revoking cannot erase copies others saved. Removed history entries are temporarily held for undo for five minutes and purged during scheduled cleanup.</p>
      <h2>Browser storage</h2>
      <p>We use browser storage to keep you signed in and remember preferences, recent searches, and recommendation choices. Signing out clears the session token. Clearing site data in your browser removes local information from that browser. Information synced to your account stays on the service until removed separately.</p>

      <h2>Service providers</h2>
      <p>Vercel hosts the website, Render runs the API, and Supabase provides the database and image storage. Brevo processes the address and email content used for verification and password resets. Google processes sign-in when you use that option. TMDB supplies movie metadata and artwork and may receive movie search terms and discovery filters. Your browser may request artwork directly from TMDB. If you use the GIF search feature, the search term is sent to GIPHY.</p>

      <h2>Retention and account deletion</h2>
      <p>We keep accounts and saved activity until you ask for deletion or remove an item through the app. Recommendation session records are scheduled for deletion after 90 days. We remove sessions linked to your account when we delete the account. Verification and reset links expire automatically.</p>
      <p>To request account deletion, email <a href={`mailto:${email}`}>{email}</a> from the address on your account. After confirming ownership, we aim to delete your account, linked Google identity, watchlist, ratings, posts, replies, and uploaded images from the live service within 30 days. If you can identify an old upload that is no longer linked to your account, include its image link so we can look it up. Copies in provider backups or operational logs may persist until they expire under the applicable provider’s schedule.</p>
      <p>For privacy questions or to request access or correction, use the same email address.</p>
    </article>
  );
}

export const metadata = { title: 'Privacy Policy - Prime Code' };

export default function PrivacyPage() {
  return (
    <section style={{ paddingTop: 0 }}>
      <div className="container page-head">
        <span className="eyebrow">Privacy Policy</span>
        <h1 className="h-section" style={{ marginTop: 22 }}>
          Privacy <span className="serif-i">Policy.</span>
        </h1>
        <div className="legal">
          <h2>1. Overview</h2>
          <p>
            This Privacy Policy explains how Prime Code collects, uses, and protects information when you visit
            getprimecode.pages.dev or use the Prime Code desktop application.
          </p>

          <h2>2. Information We Collect</h2>
          <ul>
            <li>
              <strong>Discord Account Information:</strong> When you sign in with Discord, we receive your Discord user
              ID, username, and avatar hash to verify your membership in the official JACK AI Discord server and link
              your desktop session.
            </li>
            <li>
              <strong>OAuth2 Server-Join Permission:</strong> We request the <code>guilds.join</code> scope solely to
              add your account to the JACK AI Discord server during sign-in. Your OAuth access token is used once and
              is not stored permanently.
            </li>
            <li>
              <strong>Security &amp; Network Metadata:</strong> Cloudflare processes your IP address and request headers
              to provide DDoS protection, rate limiting, and Turnstile human verification.
            </li>
          </ul>

          <h2>3. Cookies &amp; Local Storage</h2>
          <ul>
            <li>
              <code>pc_cf_clearance</code> — HttpOnly security cookie set for 1 hour after passing Cloudflare
              Turnstile verification.
            </li>
            <li>
              <code>pc_discord</code> — HttpOnly session cookie storing your Discord ID and username during login.
            </li>
            <li>
              <code>pc_oauth_state</code> — Short-lived HttpOnly cookie used to prevent CSRF during Discord OAuth2.
            </li>
          </ul>

          <h2>4. How We Use Your Data</h2>
          <ul>
            <li>Verify your membership in the JACK AI Discord server.</li>
            <li>Authenticate and maintain your Prime Code desktop app session.</li>
            <li>Protect our website and APIs from bots, spam, and DDoS attacks.</li>
          </ul>

          <h2>5. Data Sharing &amp; Retention</h2>
          <p>
            We do not sell, rent, or trade your personal information. Temporary device login codes expire automatically
            after 10 minutes, and rate-limit/clearance records expire within 1 to 60 minutes.
          </p>

          <h2>6. Your Rights &amp; Contact</h2>
          <p>
            You can revoke Prime Code&apos;s Discord access at any time from your Discord User Settings under
            Authorized Apps. For privacy questions or data removal requests, reach out to the team in the JACK AI
            Discord server.
          </p>

          <p className="hint" style={{ marginTop: 40 }}>
            Prime Code · JACK AI · Last updated 2026-12-17
          </p>
        </div>
      </div>
    </section>
  );
}

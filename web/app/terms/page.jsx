export const metadata = { title: 'Terms & Conditions - Prime Code' };

export default function TermsPage() {
  return (
    <section style={{ paddingTop: 0 }}>
      <div className="container page-head">
        <span className="eyebrow">Terms &amp; Conditions</span>
        <h1 className="h-section" style={{ marginTop: 22 }}>
          Terms of <span className="serif-i">Service.</span>
        </h1>
        <div className="legal">
          <h2>1. Acceptance of Terms</h2>
          <p>
            By downloading, installing, or signing in to Prime Code (desktop application or website), you agree to be
            bound by these Terms &amp; Conditions and our Privacy Policy. If you do not agree, do not use Prime Code.
          </p>

          <h2>2. Access &amp; JACK AI Discord Membership</h2>
          <p>
            Access to Prime Code is provided to members of the official JACK AI Discord server. When you sign in with
            Discord, you authorize our bot to add your account to the JACK AI server if you are not already a member.
            You must remain a member in good standing to keep your desktop session active.
          </p>

          <h2>3. License &amp; Permitted Use</h2>
          <ul>
            <li>Prime Code is granted for personal and development use on your own devices.</li>
            <li>You may not reverse-engineer, redistribute, resell, or share modified builds of Prime Code.</li>
            <li>You may not attempt to bypass Discord server verification, rate limits, or Cloudflare security checks.</li>
          </ul>

          <h2>4. Account Suspension &amp; Revocation</h2>
          <p>
            We reserve the right to revoke or suspend access at any time if you leave or are removed from the JACK AI
            Discord server, abuse API endpoints, or violate community guidelines.
          </p>

          <h2>5. AI Output &amp; Local Code Execution</h2>
          <p>
            Prime Code assists with writing, editing, and running code on your machine. You are solely responsible for
            reviewing, testing, and approving any commands, file changes, or generated code before using them in
            production.
          </p>

          <h2>6. Third-Party Services</h2>
          <p>
            Prime Code integrates with third-party services including Discord (authentication and server membership) and
            Cloudflare (security, DDoS protection, and Turnstile verification). Your use of those services is also
            subject to their respective terms.
          </p>

          <h2>7. Disclaimer &amp; Limitation of Liability</h2>
          <p>
            Prime Code is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranties of any kind.
            To the maximum extent permitted by law, Prime Code and JACK AI are not liable for any data loss, downtime,
            or damages arising from your use of the software.
          </p>

          <h2>8. Changes to These Terms</h2>
          <p>
            We may update these Terms &amp; Conditions from time to time. Continued use of Prime Code after updates
            constitutes acceptance of the revised terms.
          </p>

          <p className="hint" style={{ marginTop: 40 }}>
            Prime Code · JACK AI · Last updated 2026-12-17
          </p>
        </div>
      </div>
    </section>
  );
}

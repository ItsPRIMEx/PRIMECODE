export const metadata = { title: 'FAQ - Prime Code' };

export default function FaqPage() {
  return (
    <section style={{ paddingTop: 0 }}>
      <div className="container page-head">
        <span className="eyebrow">FAQ</span>
        <h1 className="h-section" style={{ marginTop: 22 }}>
          Frequently Asked <span className="serif-i">Questions.</span>
        </h1>
        <div className="legal">
          <h2>How do I get access to Prime Code?</h2>
          <p>
            Download Prime Code for Windows, click Sign in with Discord, accept the Terms &amp; Conditions and Privacy
            Policy, and complete the Discord prompt. Our bot automatically adds you to the official JACK AI Discord
            server and unlocks the app.
          </p>

          <h2>Do I need a license key or subscription?</h2>
          <p>
            No. Prime Code does not use license keys, ads, or paid tiers. Access is tied directly to your Discord account
            and your membership in the JACK AI Discord server.
          </p>

          <h2>Why does Discord ask for &ldquo;Join servers for you&rdquo;?</h2>
          <p>
            That permission lets our bot automatically add your Discord account to the JACK AI server during sign-in so
            you don&apos;t have to look for an invite link manually.
          </p>

          <h2>What happens if I leave the JACK AI Discord server?</h2>
          <p>
            The desktop app periodically checks your server membership. If you leave the server, your session pauses
            until you rejoin and sign in again.
          </p>

          <h2>Why do I see a &ldquo;Performing security verification&rdquo; screen?</h2>
          <p>
            getprimecode.pages.dev uses Cloudflare Turnstile and rate limiting to block automated bots, scrapers, and
            DDoS traffic. Normal browsers pass verification automatically in a couple of seconds.
          </p>

          <h2>What if Sign in with Discord says my browser didn&apos;t open?</h2>
          <p>
            When the desktop app starts signing in, it shows the login link on screen. Click the link to copy it, open
            it in your browser, complete the verification, and the desktop app will unlock automatically.
          </p>

          <h2>Where can I get help or report a bug?</h2>
          <p>
            Join the official JACK AI Discord server at{' '}
            <a
              href="https://discord.gg/syj7VbRSyh"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--text)', textDecoration: 'underline' }}
            >
              https://discord.gg/syj7VbRSyh
            </a>{' '}
            and open a support thread or message the team there.
          </p>

          <p className="hint" style={{ marginTop: 40 }}>
            Prime Code · JACK AI · Last updated 2026-12-17
          </p>
        </div>
      </div>
    </section>
  );
}

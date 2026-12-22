import Link from 'next/link';
import './globals.css';

export const metadata = {
  title: 'Prime Code · Coding agent for Windows',
  description:
    'Prime Code is a coding agent for Windows. Download the installer and sign in with Discord to verify your membership in the JACK AI server.',
  icons: {
    icon: '/logo.png',
  },
};

const DISCORD_INVITE = 'https://discord.gg/syj7VbRSyh';
const RELEASES_URL = 'https://github.com/ItsPRIMEx/PRIMECODE/releases';

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <noscript>
          <style>{`[data-reveal]{opacity:1!important}`}</style>
        </noscript>
      </head>
      <body>
        <Nav />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}

function Nav() {
  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link href="/" className="brand" aria-label="Prime Code home">
          <img src="/logo.png" alt="" className="brand-mark-img" />
          <span>Prime Code</span>
        </Link>
        <nav className="nav-links" aria-label="Primary">
          <Link href="/#access">How access works</Link>
          <Link href="/#download">Download</Link>
          <Link href="/#changelog">Changelog</Link>
          <Link href="/faq">FAQ</Link>
        </nav>
        <Link href="/login" className="btn btn-primary btn-sm nav-cta">
          Sign in with Discord
        </Link>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer>
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <Link href="/" className="brand">
              <img src="/logo.png" alt="" className="brand-mark-img" />
              <span>Prime Code</span>
            </Link>
            <p className="footer-blurb">
              A desktop coding agent for Windows, unlocked for members of the JACK AI Discord server.
            </p>
          </div>
          <div className="footer-col">
            <span className="footer-head">Product</span>
            <Link href="/#access">How access works</Link>
            <Link href="/#download">Download</Link>
            <Link href="/#changelog">Changelog</Link>
            <Link href="/faq">FAQ</Link>
          </div>
          <div className="footer-col">
            <span className="footer-head">Community</span>
            <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">
              Discord server &#8599;
            </a>
            <Link href="/login">Sign in with Discord</Link>
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
              GitHub releases &#8599;
            </a>
          </div>
          <div className="footer-col">
            <span className="footer-head">Legal</span>
            <Link href="/terms">Terms of Service</Link>
            <Link href="/privacy">Privacy Policy</Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span className="footer-note">© 2026 Prime Code</span>
          <span className="footer-note">Independent project. Not affiliated with Discord.</span>
        </div>
      </div>
    </footer>
  );
}

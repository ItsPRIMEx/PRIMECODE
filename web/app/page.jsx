'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import CopyButton from '@/components/CopyButton';
import { useStats } from '@/components/LiveStats';

const DISCORD_INVITE = 'https://discord.gg/syj7VbRSyh';
const RELEASES_URL = 'https://github.com/ItsPRIMEx/PRIMECODE/releases';
const VIRUSTOTAL_URL =
  'https://www.virustotal.com/gui/file/274e3f659e8237bfa1f7f2455d2e8dc67384b69446f9cd21cea6f7c8e57e6fc7';
const RELEASE = {
  version: '2.2.31',
  size: '270.3 MB',
  fileName: 'Prime-Code-Setup-2.2.31.exe',
  bytes: 283429133,
  sha256: '71DC00CAE408E3C14B75C4583BF275EAC281DA2BF2C73134DA72606DC0D78DC7',
  published: 'January 2, 2027',
  publishedAt: '2027-01-02T03:58:00Z',
};
const PREVIOUS_RELEASE = {
  version: '2.2.30',
  size: '270.3 MB',
  fileName: 'Prime-Code-Setup-2.2.30.exe',
  bytes: 283428347,
  sha256: '8E52F5FCB3E312862D3B82B8CBB67607784A6BA5728CDCE9C3E83A6C10B0142E',
  published: 'December 30, 2026',
};
// Server boosters get a new release first; everyone else gets it after this window.
const EARLY_ACCESS_HOURS = 1;
const EARLY_UNTIL = new Date(Date.parse(RELEASE.publishedAt) + EARLY_ACCESS_HOURS * 3600 * 1000);
const EARLY_UNTIL_LABEL = EARLY_UNTIL.toLocaleDateString('en-US', {
  month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});
const OLD_RELEASES = [
  { version: '2.2.30', size: '270.3 MB', date: 'Dec 30, 2026' },
  { version: '2.2.29', size: '248.1 MB', date: 'Dec 25, 2026' },
  { version: '2.2.28', size: '248.1 MB', date: 'Dec 24, 2026' },
  { version: '2.2.27', size: '248.1 MB', date: 'Dec 24, 2026' },
  { version: '2.2.26', size: '248.1 MB', date: 'Dec 23, 2026' },
  { version: '2.2.25', size: '248.2 MB', date: 'Dec 23, 2026' },
  { version: '2.2.24', size: '248.2 MB', date: 'Dec 23, 2026' },
  { version: '2.2.22', size: '248.2 MB', date: 'Dec 22, 2026' },
  { version: '2.2.21', size: '248.2 MB', date: 'Dec 22, 2026' },
  { version: '2.2.20', size: '313.1 MB', date: 'Dec 21, 2026' },
];

const CHANGELOG = [
  {
    version: '2.2.31',
    date: 'January 2, 2027',
    notes: [
      'Broken WARP repair: if WARP is installed but its service is stopped or disconnected, reset starts and repairs it automatically instead of failing.',
      'Tor fallback: if Tor is installed, reset uses it as a backup route with multi-circuit rotation.',
      'Better route checks: usage checks run through the exact same connection path as chat, so a reset only completes when chat actually works.',
      'Smarter failure messages: surfaces the real reason when a reset cannot go through instead of a generic error.',
      'Run timer and cancel safety: bounded probe timeouts prevent infinite hangs and cancelling a reset no longer breaks the next run.',
      'Automatic port-conflict recovery on startup if a stale background service is holding port 28894.',
    ],
  },
  {
    version: '2.2.30',
    date: 'December 29, 2026',
    notes: [
      'Removed Auto JB and SOCKS5 mode; Proxy mode now uses only your saved proxies.',
      'Bundled Tor, Lantern and Psiphon runtimes inside the installer; WARP, Windscribe and Mullvad auto-install with winget when missing.',
      'Reset now uses the bypass engine rotation in every mode and clears stale routes on failure.',
      'Installer creates missing local server data folders so the app starts clean on new profiles.',
      'Server boosters get new releases 48 hours before everyone else.',
      'Bottom pills bar now stays hidden; click the titlebar reset control to open the dashboard.',
      'WARP rotation, saved-proxy checks, URnetwork Pro fallback and expired Mullvad accounts now recover cleanly.',
      'Early builds stay off the public latest feed until the booster window ends.',
    ],
  },
  {
    version: '2.2.29',
    date: 'December 25, 2026',
    notes: [
      'Prioritized Cloudflare WARP first in usage resets, followed by all saved custom proxies and Tor fallback.',
      'Fixed ProxyClient() aborting on warp-cli.exe stderr output (such as under Cloudflare One Client) and restored printing the exact failure reason before RESET INCOMPLETE.',
    ],
  },
  {
    version: '2.2.28',
    date: 'December 24, 2026',
    notes: [
      'Fixed WARP 26% hang and same-IP loops by falling back to full-tunnel WireGuard in warp-new and escalating when Repair-Warp returns the same exit IP.',
      'Fixed reset launcher failures on Windows usernames/TEMP paths with special characters (&, !, ^, etc.) by falling back to a safe reset-tmp directory.',
      'Updated SQLite database lock recovery to also terminate stale opencode-cli-staged.exe processes on startup.',
    ],
  },
  {
    version: '2.2.27',
    date: 'December 24, 2026',
    notes: [
      'Added custom saved proxy manager in the titlebar Proxies pill (with canonical userinfo encoding, stale-route watchdog, and direct bypass for getprimecode.pages.dev).',
      'Fixed WARP 26% hang during usage resets by renewing registration and falling back to full-tunnel WireGuard mode when MASQUE proxy stalls.',
      'Made app updates click-only (disabled background auto-download and silent install on quit) and added SQLite lock recovery on server startup.',
    ],
  },
  {
    version: '2.2.26',
    date: 'December 23, 2026',
    notes: [
      'Added full Arcode reset rotation fallback chain (WARP WireGuard/MASQUE repair, warp-flip, warp-new, Tor NEWNYM, and free proxy bypass), and only marks reset complete when free usage is verified.',
      'Fixed reset console startup reliability, single-flight locking, and visible PowerShell window for manual resets; bypassed proxy for the Prime Code account service.',
      'Fixed Freebuff sign-in dialog ServerContext error, split Usage, Freebuff, and Reset into separate titlebar pills, added SQLite lock recovery on server startup, and refreshed bundled Prime prompt packs.',
    ],
  },
  {
    version: '2.2.25',
    date: 'December 23, 2026',
    notes: [
      'Fixed the Freebuff button in the titlebar usage pill so it preselects Freebuff in the provider sign-in dialog instead of opening the generic provider picker.',
      'About tab reports the installed app version (2.2.25).',
    ],
  },
  {
    version: '2.2.24',
    date: 'December 23, 2026',
    notes: [
      'Fixed usage resets failing when WARP stalled at Connecting or returned the same exit IP; reset now repairs WARP, cycles protocol, waits for Connected, and renews the tunnel registration.',
      'Added a Freebuff sign-in button to the titlebar usage pill that opens the Freebuff provider sign-in flow.',
      'Removed Antigravity support completely, including the bundled plugin, provider icons, and Open-in-app entries; old plugin config entries are cleaned up automatically.',
      'About tab reports the installed app version (2.2.24).',
    ],
  },
  {
    version: '2.2.23',
    date: 'December 23, 2026',
    notes: [
      'Removed automatic update checks at startup and every 10 minutes; the corner Update button now checks when clicked, notifies when an update is ready, and installs it.',
      'Blocked downgrades so an older release is never offered as an update.',
      'Fixed staged updates: the installer ships the --stage handler again, so updates unpack next to the app and install without the interactive setup flow.',
      'Added a titlebar usage pill next to the window controls showing tokens used today, allowance left, and reset progress.',
      'Added a reset button inside the usage pill and made the reset PowerShell start hidden with no console window.',
      'Kept the refreshed Prime and Prime Strict prompt packs and preserved custom packs.',
      'About tab reports the installed app version (2.2.23).',
    ],
  },
  {
    version: '2.2.22',
    date: 'December 22, 2026',
    notes: [
      'Refreshed the bundled Prime and Prime Strict prompt packs with the updated operating sheet.',
      'Saved copies of the bundled packs refresh automatically on startup; custom packs are preserved.',
      'About tab reports the installed app version (2.2.22).',
    ],
  },
  {
    version: '2.2.21',
    date: 'December 22, 2026',
    notes: [
      'Automatic usage reset now works natively and stays on without a visible switch.',
      'Added a /reset slash command to reset usage directly from the composer.',
      'Removed the manual reset buttons and auto-reset controls from the composer and settings.',
      'About tab reports the installed app version (2.2.21).',
    ],
  },
  {
    version: '2.2.20',
    date: 'December 22, 2026',
    notes: [
      'Usage reset now rotates the route while Prime Code stays open instead of closing and relaunching the app.',
      'Account verification and model requests now follow the fresh route, fixing account unreachable and HTTP 403 errors after a reset.',
      'Proxy fallback now checks both opencode.ai and getprimecode.pages.dev, retries SSL and tunnel failures, and tries up to 20 proxies before giving up.',
      'About tab reports the installed app version (2.2.20).',
    ],
  },
  {
    version: '2.2.19',
    date: 'December 21, 2026',
    notes: [
      'Fixed the usage reset relaunch so Prime Code opens with a normal visible window instead of starting hidden.',
      'Reset relaunch now confirms the app stayed running and reports a clear error if it exits immediately.',
      'Automatic usage reset still shows its progress console and restarts the app when the limit runs out.',
      'About tab reports the installed app version (2.2.19).',
    ],
  },
  {
    version: '2.2.18',
    date: 'December 21, 2026',
    notes: [
      'Automatic usage reset now shows its progress console instead of closing and relaunching silently.',
      'The relaunched app stays detached from the reset console so its logs stay clean.',
      'Auto-reset tooltip now states that Prime Code restarts when the limit runs out.',
      'Hardened prompt pack migration against malformed saved entries.',
      'About tab reports the installed app version (2.2.18).',
    ],
  },
  {
    version: '2.2.17',
    date: 'December 21, 2026',
    notes: [
      'Usage reset fallback now runs natively in PowerShell with no Node plugin dependency.',
      'Fetches public proxy lists, verifies proxies with CONNECT + TLS probes, skips dead entries, tries up to 3 live proxies, writes proxy and TLS settings, and verifies free usage before relaunching.',
      'Bundled Prime prompt pack updated to PRIME CODE, refreshing untouched older packs while preserving custom edits.',
      'About tab reports the installed app version (2.2.17).',
    ],
  },
  {
    version: '2.2.16',
    date: 'December 21, 2026',
    notes: [
      'Usage reset now falls back to the opencode-bypass proxy rotator after 5 failed WARP route rotations.',
      'Bypass fallback writes the selected proxy and TLS settings to the service environment and is verified with the usage probe before relaunch.',
      'About tab reports the installed app version (2.2.16).',
    ],
  },
  {
    version: '2.2.15',
    date: 'December 21, 2026',
    notes: [
      'Removed the PRIME CODE watermark from the titlebar that overlapped model and header controls.',
      'About tab reports the installed app version (2.2.15).',
    ],
  },
  {
    version: '2.2.14',
    date: 'December 21, 2026',
    notes: [
      'New sessions now always include a completion baseline, even with Auto-apply off, so tasks are finished and verified instead of stopping partway.',
      'Custom prompt packs still override the baseline when Auto-apply is on.',
      'About tab reports the installed app version (2.2.14).',
    ],
  },
  {
    version: '2.2.13',
    date: 'December 20, 2026',
    notes: [
      'Fixed the app failing to start when a previous CLI process still had opencode-cli.exe open. The local CLI is now staged as opencode-cli-staged.exe.',
      'The About tab now reports the installed app version (2.2.13).',
      'Usage reset flow restyled, and it now closes on its own when it finishes.',
    ],
  },
  {
    version: '2.2.12',
    date: 'December 20, 2026',
    notes: [
      'Restyled the usage reset flow and launch Cloudflare One Client before rotating the proxy route.',
      'Proxy rotation retries up to 20 route changes until free usage is confirmed.',
      'About tab reports the installed app version (2.2.12).',
    ],
  },
  {
    version: '2.2.10',
    date: 'December 20, 2026',
    notes: [
      'Antigravity is now detected when the agy CLI is installed outside the default PATH.',
      'Fixed Antigravity and Freebuff sign-in failing with an HTTP 500 error. The app now shows a connection error with the install link instead.',
      'Bundled the updated Antigravity and Freebuff plugins and the Discord Rich Presence module.',
    ],
  },
];

const FAQ_PREVIEW = [
  {
    q: 'Do I need a license key?',
    a: 'No. Access is tied to your Discord account and your membership in the JACK AI server. There is nothing to paste into the app.',
  },
  {
    q: 'Why does Discord ask for \u201cJoin servers for you\u201d?',
    a: 'That permission lets our bot add you to the JACK AI server during sign-in, so you do not need to find an invite link first. You can remove it later in Discord under Settings \u2192 Authorized Apps.',
  },
  {
    q: 'What happens if I leave the Discord server?',
    a: 'Prime Code checks your membership while it runs. If you leave the server, access pauses until you rejoin and sign in again.',
  },
  {
    q: 'Is there a Mac or Linux build?',
    a: 'Not at the moment. The installer on this page is for Windows (x64) only.',
  },
];

function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!els.length) return;
    const showAll = () => els.forEach(el => el.classList.add('is-in'));
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof IntersectionObserver === 'undefined'
    ) {
      showAll();
      return;
    }
    let io;
    try {
      io = new IntersectionObserver(
        entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-in');
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01, rootMargin: '0px 0px -24px 0px' }
      );
      els.forEach(el => io.observe(el));
    } catch {
      showAll();
    }
    return () => io?.disconnect();
  }, []);
}

function CountUp({ value }) {
  const [display, setDisplay] = useState(null);
  const currentRef = useRef(0);

  useEffect(() => {
    if (value == null) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      currentRef.current = value;
      setDisplay(value);
      return;
    }
    const from = currentRef.current;
    const start = performance.now();
    const duration = 900;
    let raf;
    const tick = now => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = value;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{display == null ? '\u2026' : display.toLocaleString('en-US')}</>;
}

export default function Home() {
  const [oldVersion, setOldVersion] = useState(OLD_RELEASES[0].version);
  const selectedOld = OLD_RELEASES.find(r => r.version === oldVersion) || OLD_RELEASES[0];
  const [earlyActive, setEarlyActive] = useState(() => Date.now() < EARLY_UNTIL.getTime());
  useEffect(() => { setEarlyActive(Date.now() < EARLY_UNTIL.getTime()); }, []);

  const data = useStats();
  const desktop = data?.downloads?.find(b => b.id === 'desktop');
  const status = data?.status;

  // Fail closed: until /api/stats says this Discord session has the booster
  // role, show the previous public release while the early window is active.
  const availableVersion = data?.earlyAccess?.availableVersion;
  const showPrevious = earlyActive && availableVersion !== RELEASE.version;
  const shown = showPrevious ? PREVIOUS_RELEASE : RELEASE;
  const version = shown.version;
  const size = shown.size;
  const fileName = shown.fileName;
  const bytes = shown.bytes;
  const SHA256 = shown.sha256;
  const PUBLISHED = shown.published;
  const downloads = desktop?.downloads;

  useReveal();

  return (
    <>
      {/* ------------------------------------------------ hero */}
      <section className="hero">
        <div className="container">
          <div className="bento">
            <div className="tile hero-card span-8" data-reveal="" style={{ '--d': '0ms' }}>
              <span className="pill">
                <span className="dot dot-live" /> Windows desktop app
              </span>
              <h1 className="hero-title">Prime Code</h1>
              <p className="hero-lead">
                A coding agent that runs on your Windows desktop. Install it, sign in with Discord
                to confirm you&apos;re a member of the JACK AI server, and the app unlocks. No
                license keys, subscriptions, or ads.
              </p>
              <div className="hero-actions">
                <a href="/api/downloads/desktop" className="btn btn-primary btn-lg">
                  Download for Windows <span className="arrow">&#8595;</span>
                </a>
                <Link href="/login" className="btn btn-ghost btn-lg">
                  Sign in with Discord
                </Link>
              </div>
              <div className="hero-foot">
                <span>v{version}</span>
                <b>&middot;</b>
                <span>{size}</span>
                <b>&middot;</b>
                <span>Windows (x64)</span>
                <b>&middot;</b>
                <span>Free for JACK AI server members</span>
              </div>
            </div>

            <aside
              className="tile release-card span-4"
              aria-label="Latest release"
              data-reveal=""
              style={{ '--d': '80ms' }}
            >
              <div className="release-head">
                <span className="release-label">Latest release</span>
                <span className="release-version">v{version}</span>
              </div>
              <dl>
                <div className="release-row">
                  <dt>File</dt>
                  <dd className="mono">{fileName}</dd>
                </div>
                <div className="release-row">
                  <dt>Size</dt>
                  <dd>
                    {size} ({bytes.toLocaleString('en-US')} bytes)
                  </dd>
                </div>
                <div className="release-row">
                  <dt>Platform</dt>
                  <dd>Windows (x64)</dd>
                </div>
                <div className="release-row">
                  <dt>Published</dt>
                  <dd>{PUBLISHED}</dd>
                </div>
                <div className="release-row">
                  <dt>Downloads</dt>
                  <dd>
                    {downloads != null ? <CountUp value={downloads} /> : '\u2026'}
                  </dd>
                </div>
              </dl>
              <div className="release-card-foot">
                <a
                  className="badge-vt"
                  href={VIRUSTOTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="VirusTotal scan result"
                >
                  <img
                    src="/virustotal-0-45.svg"
                    alt="VirusTotal: 0/45 detections on v2.2.12 build"
                    width="232"
                    height="44"
                  />
                </a>
                <span className="vt-note">VirusTotal &middot; v2.2.12 build</span>
              </div>
            </aside>

            <div
              className="tile stat-tile span-4"
              data-reveal=""
              style={{ '--d': '160ms' }}
            >
              <span className="stat-label">
                <span className="dot dot-live pulse" /> Installer downloads
              </span>
              <span className="stat-num">
                {downloads != null ? <CountUp value={downloads} /> : '\u2026'}
              </span>
              <span className="stat-sub">Windows installer &middot; v{version}</span>
            </div>
            <div
              className="tile stat-tile accent span-4"
              data-reveal=""
              style={{ '--d': '230ms' }}
            >
              <span className="stat-label">
                <span className="dot dot-live" /> App users
              </span>
              <span className="stat-num">
                {status ? <CountUp value={status.totalAppUsers} /> : '\u2026'}
              </span>
              <span className="stat-sub">Installs reporting in</span>
            </div>
            <div
              className="tile stat-tile span-4"
              data-reveal=""
              style={{ '--d': '300ms' }}
            >
              <span className="stat-label">
                <span className="dot" /> Discord members
              </span>
              <span className="stat-num">
                {status ? <CountUp value={status.serverMembers} /> : '\u2026'}
              </span>
              <span className="stat-sub">JACK AI server</span>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ access + about */}
      <section id="access" className="section-row">
        <div className="container">
          <div className="bento">
            <div className="tile access-card span-7" data-reveal="" style={{ '--d': '0ms' }}>
              <span className="card-label">Access</span>
              <h2>Join the server. Then sign in once.</h2>
              <p className="card-lead">
                There is no checkout and no key to redeem. Access follows your Discord account and
                your membership in the JACK AI server.
              </p>
              <ol className="steps">
                <li className="step-tile">
                  <span className="step-chip">01</span>
                  <h3>Join the JACK AI Discord server</h3>
                  <p>
                    Access is limited to server members. If you&apos;re not in the server yet, join
                    with the invite link:{' '}
                    <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">
                      discord.gg/syj7VbRSyh
                    </a>
                    .
                  </p>
                </li>
                <li className="step-tile">
                  <span className="step-chip">02</span>
                  <h3>Install Prime Code and sign in</h3>
                  <p>
                    Run the installer, open the app, and choose Sign in with Discord. Approve the
                    request in your browser and return to the app.
                  </p>
                </li>
                <li className="step-tile">
                  <span className="step-chip">03</span>
                  <h3>Keep your server membership</h3>
                  <p>
                    Prime Code checks your membership while it runs. If you leave the server, your
                    session pauses until you rejoin and verify again.
                  </p>
                </li>
              </ol>
              <p className="note-box">
                <strong>About the &ldquo;Join servers for you&rdquo; permission:</strong> Discord
                asks for it during sign-in so our bot can add your account to the JACK AI server
                automatically. You can remove it at any time under Discord Settings &rarr;
                Authorized Apps.
              </p>
            </div>

            <div className="tile about-card span-5" data-reveal="" style={{ '--d': '90ms' }}>
              <span className="card-label">About</span>
              <h2>About Prime Code</h2>
              <p>
                Prime Code is a coding agent for Windows. It runs on your own machine and works
                inside your local projects: reading and editing files, running commands, and keeping
                a session open while you review changes.
              </p>
              <p>
                Access is handled through Discord instead of license keys. If you&apos;re a member of
                the JACK AI server, the app unlocks after sign-in and keeps checking that membership
                while it runs. There are no paid tiers, ad panels, or checkout pages.
              </p>
              <dl className="glance">
                <div className="glance-row">
                  <dt>App</dt>
                  <dd>Prime Code for Windows</dd>
                </div>
                <div className="glance-row">
                  <dt>Version</dt>
                  <dd>{version}</dd>
                </div>
                <div className="glance-row">
                  <dt>Platform</dt>
                  <dd>Windows (x64)</dd>
                </div>
                <div className="glance-row">
                  <dt>Access</dt>
                  <dd>JACK AI Discord membership</dd>
                </div>
                <div className="glance-row">
                  <dt>Price</dt>
                  <dd>Free for server members</dd>
                </div>
                <div className="glance-row">
                  <dt>Updates</dt>
                  <dd>Built-in updater</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ download */}
      <section id="download" className="section-row">
        <div className="container">
          <div className="bento">
            <div className="tile download-card span-7" data-reveal="" style={{ '--d': '0ms' }}>
              <span className="card-label">Windows installer &middot; x64</span>
              <h2>Download Prime Code {version}</h2>
              <p className="dl-copy">
                One installer for everyone. After it installs, open Prime Code and sign in with
                Discord once to verify your membership in the JACK AI server.
              </p>
              {earlyActive && (
                <p className="dl-early">
                  <strong>Server boosters get v{version} early.</strong> Everyone else gets it on {EARLY_UNTIL_LABEL}. Sign in with Discord and boost the server to unlock it now.
                </p>
              )}
              <div className="dl-actions">
                <a href="/api/downloads/desktop" className="btn btn-primary btn-lg">
                  Download for Windows <span className="arrow">&#8595;</span>
                </a>
                <span className="dl-size">{size} &middot; .exe</span>
              </div>
              <div className="dl-old">
                <label htmlFor="old-version-select" className="card-label">
                  Previous version
                </label>
                <select
                  id="old-version-select"
                  className="dl-select"
                  value={oldVersion}
                  onChange={e => setOldVersion(e.target.value)}
                >
                  {OLD_RELEASES.map(r => (
                    <option key={r.version} value={r.version}>
                      v{r.version} ({r.date}) &middot; {r.size}
                    </option>
                  ))}
                </select>
                <a
                  href={`/api/downloads/desktop?version=${oldVersion}`}
                  className="btn btn-ghost btn-sm"
                >
                  Download v{oldVersion} <span className="arrow">&#8595;</span>
                </a>
                <span className="dl-size">{selectedOld.size} &middot; .exe</span>
              </div>
              <div className="dl-hash">
                <span className="card-label">SHA-256</span>
                <div className="hash-line">
                  <code>{SHA256}</code>
                  <CopyButton text={SHA256} label="Copy" />
                </div>
              </div>
              <div className="dl-foot">
                <a
                  className="badge-vt"
                  href={VIRUSTOTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="VirusTotal scan result"
                >
                  <img
                    src="/virustotal-0-45.svg"
                    alt="VirusTotal: 0/45 detections on v2.2.12 build"
                    width="232"
                    height="44"
                  />
                </a>
                <span className="vt-caption">
                  Opens the{' '}
                  <a href={VIRUSTOTAL_URL} target="_blank" rel="noopener noreferrer">
                    VirusTotal report for the v2.2.12 build
                  </a>
                  .
                </span>
              </div>
            </div>

            <div className="tile facts-card span-5" data-reveal="" style={{ '--d': '90ms' }}>
              <span className="card-label">Release facts</span>
              <h2>Build {version}</h2>
              <dl className="facts">
                <div className="fact-row">
                  <dt>File</dt>
                  <dd>{fileName}</dd>
                </div>
                <div className="fact-row">
                  <dt>Version</dt>
                  <dd>{version}</dd>
                </div>
                <div className="fact-row">
                  <dt>Size</dt>
                  <dd>{size}</dd>
                </div>
                <div className="fact-row">
                  <dt>Bytes</dt>
                  <dd>{bytes.toLocaleString('en-US')}</dd>
                </div>
                <div className="fact-row">
                  <dt>Published</dt>
                  <dd>{PUBLISHED}</dd>
                </div>
                <div className="fact-row">
                  <dt>Channel</dt>
                  <dd>GitHub Releases</dd>
                </div>
              </dl>
              <a
                className="fact-link"
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                All releases on GitHub &#8599;
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------ changelog + FAQ */}
      <section id="changelog" className="section-row">
        <div className="container">
          <div className="bento">
            <div className="tile log-card span-7" data-reveal="" style={{ '--d': '0ms' }}>
              <div className="card-head">
                <h2>Changelog</h2>
                <a
                  className="card-link"
                  href={RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Release notes on GitHub &#8599;
                </a>
              </div>
              {CHANGELOG.map(r => (
                <div className="log-entry" key={r.version}>
                  <div>
                    <span className="log-ver">v{r.version}</span>
                    <span className="log-date">{r.date}</span>
                  </div>
                  <ul className="log-notes">
                    {r.notes.map(n => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div
              className="tile faq-card span-5"
              id="faq"
              data-reveal=""
              style={{ '--d': '90ms' }}
            >
              <div className="card-head">
                <h2>Common questions</h2>
                <Link className="card-link" href="/faq">
                  Full FAQ &rarr;
                </Link>
              </div>
              <div className="faq">
                {FAQ_PREVIEW.map(f => (
                  <details className="faq-item" key={f.q}>
                    <summary>{f.q}</summary>
                    <p>{f.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

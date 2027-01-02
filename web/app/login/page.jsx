'use client';

import Link from 'next/link';
import { useEffect, useState, useCallback, useRef } from 'react';

const TURNSTILE_SITE_KEY = '0x4AAAAAAG0IrOscUWFIRA_h';

async function readJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: `Server error (HTTP ${res.status})` };
  }
}

export default function DiscordLoginPage() {
  const [discord, setDiscord] = useState(null);
  const [signingIn, setSigningIn] = useState(false);
  const [checking, setChecking] = useState(false);
  const [deviceCode, setDeviceCode] = useState(null);
  const [turnstileToken, setTurnstileToken] = useState(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const turnstileRef = useRef(null);
  const [gateway, setGateway] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const verifyMembership = useCallback(async (dc, user) => {
    setChecking(true);
    setError(null);
    try {
      const r = await fetch('/api/auth/discord/verify-member', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceCode: dc || undefined,
        }),
      });
      const d = await readJson(r);
      if (!d.ok) {
        setError(d.message || d.error || 'Server verification failed');
        return;
      }
      if (d.requiresGateway && d.gatewayUrl) {
        setGateway(d);
        setResult(null);
        return;
      }
      setGateway(null);
      setResult(d);
      if (dc) sessionStorage.removeItem('pc_device_code');
    } catch (e) {
      setError(e.message || 'Verification failed');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const dc = params.get('deviceCode') || sessionStorage.getItem('pc_device_code');
    if (dc) {
      sessionStorage.setItem('pc_device_code', dc);
      setDeviceCode(dc);
    }

    const authErr = params.get('auth_error');
    if (authErr) {
      setError(`Discord sign-in error: ${authErr}`);
    }

    fetch('/api/auth/discord')
      .then(readJson)
      .then(d => {
        if (d.ok && d.discordId) {
          setDiscord(d);
          verifyMembership(dc, d);
        }
      })
      .catch(() => {});
  }, [verifyMembership]);

  useEffect(() => {
    if (discord) return;
    let widgetId = null;
    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current || widgetId !== null) return;
      widgetId = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: token => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(null),
        'error-callback': () => setTurnstileToken(null),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existing = document.querySelector('script[data-turnstile]');
      if (existing) {
        existing.addEventListener('load', renderWidget);
      } else {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.defer = true;
        s.setAttribute('data-turnstile', '1');
        s.onload = renderWidget;
        document.head.appendChild(s);
      }
    }

    return () => {
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.remove(widgetId); } catch {}
      }
    };
  }, [discord]);

  async function signIn() {
    if (!acceptedTerms) {
      setError('Please accept the Terms & Conditions and Privacy Policy first.');
      return;
    }
    if (!turnstileToken) {
      setError('Please complete the human verification check first.');
      return;
    }
    setSigningIn(true);
    setError(null);
    try {
      const r = await fetch('/api/auth/discord', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turnstileToken }),
      });
      const d = await readJson(r);
      if (!d.ok) throw new Error(d.error || 'auth failed');
      if (d.mode === 'oauth' && d.authUrl) {
        window.location.href = d.authUrl;
        return;
      }
      setDiscord(d);
      verifyMembership(deviceCode, d);
    } catch (e) {
      setError(e.message);
    } finally {
      setSigningIn(false);
    }
  }

  return (
    <section style={{ paddingTop: 0 }}>
      <div className="container page-head">
        <div className="portal-wrap">
          <span className="eyebrow">Discord Access</span>
          <h1 className="h-section" style={{ marginTop: 22 }}>
            Sign in with Discord to verify your <span className="serif-i">server membership.</span>
          </h1>
          <p className="lead">
            Connect your Discord account once. If you&apos;re in our server, Prime Code unlocks automatically.
          </p>

          {error && (
            <div className="warn-box" style={{ marginTop: 16 }} role="alert">
              {error}
            </div>
          )}

          <div className="portal-steps">
            <div className={`card-deep portal-step${discord ? ' is-done' : ' is-active'}`}>
              <div className="step-head">
                <div className="step-title">
                  <span className="step-index">1</span>
                  Discord sign-in
                </div>
                {discord && (
                  <span className="status-chip"><span className="dot dot-live" />Signed in</span>
                )}
              </div>
              <p className="step-sub">
                Sign in with your Discord account so we can check if you&apos;re in our server.
              </p>
              {discord ? (
                <div className="cp-line">
                  <span className="mono-meta">session</span>
                  <span className="cp-mono">@{discord.username}</span>
                </div>
              ) : (
                <div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      marginBottom: 14,
                      fontSize: 13,
                      color: 'var(--body)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={e => setAcceptedTerms(e.target.checked)}
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      I agree to the{' '}
                      <Link
                        href="/terms"
                        onClick={e => e.stopPropagation()}
                        style={{ color: 'var(--text)', textDecoration: 'underline' }}
                      >
                        Terms &amp; Conditions
                      </Link>{' '}
                      and{' '}
                      <Link
                        href="/privacy"
                        onClick={e => e.stopPropagation()}
                        style={{ color: 'var(--text)', textDecoration: 'underline' }}
                      >
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>
                  <div ref={turnstileRef} style={{ marginBottom: 14 }} />
                  <button
                    className="btn btn-white"
                    onClick={signIn}
                    disabled={signingIn || !turnstileToken || !acceptedTerms}
                  >
                    {signingIn && <span className="spinner" />}
                    Sign in with Discord
                  </button>
                </div>
              )}
            </div>

            <div className={`card-deep portal-step${discord && !result && !gateway ? ' is-active' : ''}${result || gateway ? ' is-done' : ''}`}>
              <div className="step-head">
                <div className="step-title">
                  <span className="step-index">2</span>
                  Server check
                </div>
                {(result || gateway) && <span className="status-chip"><span className="dot dot-live" />Verified</span>}
              </div>
              <p className="step-sub">
                Checks that your Discord account is in the JACK AI Discord server (
                <a
                  href="https://discord.gg/syj7VbRSyh"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--text)', textDecoration: 'underline' }}
                >
                  discord.gg/syj7VbRSyh
                </a>
                ).
              </p>

              {discord && !result && !gateway && (
                <div className="cp-box">
                  <div className="cp-line">
                    <span className="mono-meta">
                      {checking ? 'Checking server membership…' : 'Ready to check membership'}
                    </span>
                    {checking && <span className="spinner" />}
                  </div>
                  {!checking && (
                    <button
                      className="btn btn-white"
                      style={{ marginTop: 12 }}
                      onClick={() => verifyMembership(deviceCode, discord)}
                    >
                      Check Membership <span className="arrow">&#8599;</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className={`card-deep portal-step${result ? ' is-active' : gateway ? ' is-active' : ''}`}>
              <div className="step-head">
                <div className="step-title">
                  <span className="step-index">3</span>
                  {gateway ? '26-hour verification' : 'Full access'}
                </div>
                {result && (
                  <span className="badge">{result.booster || result.lifetime ? 'BOOSTER · LIFETIME' : result.weekendNoAds ? 'HAPPY WEEKEND · NO ADS' : '26H PASS'}</span>
                )}
              </div>

              {gateway ? (
                <div className="cp-box">
                  <p className="step-sub">
                    Non-boosters complete one quick ShrinkMe.io verification every 26 hours. Server Boosters skip ads automatically.
                  </p>
                  <a
                    href={gateway.gatewayUrl}
                    className="btn btn-white"
                    rel="noopener noreferrer"
                  >
                    Verify via ShrinkMe (26h Access) <span className="arrow">&#8599;</span>
                  </a>
                </div>
              ) : result ? (
                <div className="key-box">
                  <div className="key-row">
                    <span className="key-label">Status</span>
                    <span className="status-chip">
                      <span className="dot dot-live" />
                      {result.booster || result.lifetime ? 'Booster · No Ads' : result.weekendNoAds ? 'Happy Weekend · No Ads (2 Days)' : 'Verified · 26h Pass'}
                    </span>
                  </div>
                  <div className="key-row">
                    <span className="key-label">Account</span>
                    <span className="cp-mono">@{discord?.username}</span>
                  </div>
                  <p className="hint">
                    {deviceCode
                      ? result.deviceLinked
                        ? 'Your Prime Code desktop app is now unlocked. You can return to the app.'
                        : 'Your browser is verified, but this desktop link expired. Start sign-in again from the Prime Code app.'
                      : result.booster || result.lifetime
                        ? 'Your Discord Booster account is verified with ad-free access.'
                        : 'Your 26-hour pass is active. You will only need to re-verify after 26 hours.'}
                  </p>
                </div>
              ) : (
                <p className="step-sub" style={{ marginBottom: 0 }}>
                  Boosters get direct ad-free access; non-boosters complete a quick ShrinkMe verification every 26 hours.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

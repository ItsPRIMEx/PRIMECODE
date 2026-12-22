'use client';

import { useEffect, useState } from 'react';

/**
 * Splash screen — a short branded boot sequence shown once per browser
 * session before the app reveals itself.
 *
 * Behavior:
 *  - plays once per session (sessionStorage flag `zc_splash`)
 *  - skipped entirely for users preferring reduced motion
 *  - click / any key dismisses early
 *  - locks body scroll while visible, releases it on exit
 */

const LINES = [
  'booting runtime',
  'linking checkpoint providers',
  'binding device id',
  'key system online',
];
const WORD = 'Prime Code';
const SHOW_MS = 2200;   // total hold before fade starts
const EXIT_MS = 520;    // fade-out length

export default function Splash() {
  const [phase, setPhase] = useState('idle'); // idle -> show -> exit -> gone
  const [line, setLine] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || sessionStorage.getItem('zc_splash') === '1') {
      setPhase('gone');
      return;
    }
    sessionStorage.setItem('zc_splash', '1');
    setPhase('show');
    document.documentElement.classList.add('splash-lock');
    const t = setTimeout(() => setPhase('exit'), SHOW_MS);
    return () => clearTimeout(t);
  }, []);

  // boot-log lines cycle while visible
  useEffect(() => {
    if (phase !== 'show') return;
    const iv = setInterval(() => setLine(l => Math.min(l + 1, LINES.length - 1)), SHOW_MS / LINES.length);
    return () => clearInterval(iv);
  }, [phase]);

  // release scroll + unmount after fade
  useEffect(() => {
    if (phase !== 'exit' && phase !== 'gone') return;
    document.documentElement.classList.remove('splash-lock');
    if (phase !== 'exit') return;
    const t = setTimeout(() => setPhase('gone'), EXIT_MS);
    return () => clearTimeout(t);
  }, [phase]);

  const skip = () => setPhase(p => (p === 'show' ? 'exit' : p));

  useEffect(() => {
    if (phase !== 'show') return;
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, [phase]);

  if (phase === 'idle' || phase === 'gone') return null;

  return (
    <div className={`splash${phase === 'exit' ? ' is-exiting' : ''}`} onClick={skip} role="presentation">
      <div className="splash-inner">
        <div className="splash-mark" aria-hidden="true">
          <img
            src="/logo.png"
            alt="Prime Code"
            style={{ width: '100%', height: '100%', borderRadius: '17px', objectFit: 'cover', display: 'block' }}
          />
          <i />
        </div>
        <div className="splash-word" aria-label="Prime Code">
          {WORD.split('').map((ch, i) => (
            <span key={i} style={{ animationDelay: `${0.12 + i * 0.05}s` }}>
              {ch === ' ' ? '\u00A0' : ch}
            </span>
          ))}
        </div>
        <div className="splash-bar" aria-hidden="true">
          <span />
        </div>
        <div className="splash-log mono" aria-hidden="true">
          {LINES[line]}
          <span className="splash-caret" />
        </div>
      </div>
      <div className="splash-foot mono">educational demo · not affiliated</div>
    </div>
  );
}

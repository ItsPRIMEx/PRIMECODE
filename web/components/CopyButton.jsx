'use client';

import { useEffect, useRef, useState } from 'react';

export default function CopyButton({ text, label = 'Copy' }) {
  const [status, setStatus] = useState('idle');
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        ta.remove();
      }
    }
    setStatus(ok ? 'copied' : 'error');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus('idle'), 1600);
  }

  return (
    <button
      className={`copy-btn${status === 'copied' ? ' copied' : ''}${status === 'error' ? ' failed' : ''}`}
      onClick={copy}
      type="button"
      aria-live="polite"
    >
      {status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : label}
    </button>
  );
}

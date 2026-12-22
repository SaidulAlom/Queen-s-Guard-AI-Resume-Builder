'use client';

import { useEffect, useRef, useState } from 'react';

interface TurnstileLike {
  render: (el: HTMLElement, options: { sitekey: string; callback: (token: string) => void; 'expired-callback'?: () => void; 'error-callback'?: () => void }) => string;
  reset: (widgetId: string) => void;
  remove?: (widgetId: string) => void;
}
function turnstileApi(): TurnstileLike | undefined {
  return (window as unknown as { turnstile?: TurnstileLike }).turnstile;
}

/** Only renders when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set; otherwise reports null token and honest status. */
export function TurnstileWidget({ nonce, onToken }: { nonce?: string; onToken: (token: string | null) => void }) {
  const siteKey = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
  const ref = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!siteKey || !ref.current) return;
    let cancelled = false;
    let widgetId: string | null = null;

    function doRender() {
      const api = turnstileApi();
      if (cancelled || !ref.current || !api) return;
      widgetId = api.render(ref.current, {
        sitekey: siteKey,
        callback: (token) => { if (!cancelled) onToken(token); },
        'expired-callback': () => { if (!cancelled) onToken(null); },
        'error-callback': () => { if (!cancelled) onToken(null); },
      });
      setReady(true);
    }

    if (turnstileApi()) {
      const t = setTimeout(doRender, 0);
      return () => {
        clearTimeout(t);
        cancelled = true;
        const api = turnstileApi();
        if (widgetId && api && typeof api.remove === 'function') api.remove(widgetId);
      };
    }

    const scriptId = 'cf-turnstile-script';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      if (nonce) script.nonce = nonce;
      document.head.appendChild(script);
    }
    script.addEventListener('load', doRender);
    return () => { cancelled = true; script?.removeEventListener('load', doRender); };
  }, [siteKey, nonce, onToken]);

  if (!siteKey) {
    return <p className="text-xs text-slate-500">Cloudflare Turnstile CAPTCHA is not configured on this deployment; database IP rate limits are enforced instead.</p>;
  }
  return (
    <div className="space-y-1">
      <div ref={ref} />
      {!ready ? <p className="text-xs text-slate-500">Loading security check…</p> : null}
    </div>
  );
}

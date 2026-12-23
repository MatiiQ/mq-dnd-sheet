import { useEffect } from 'react';

// The message of the last cast, at the bottom of the screen for 4 seconds. Always mounted, so a screen reader hears the
// change; n counts casts, so the same text again is a new message and restarts the time.
export function CastMessage({ msg, onDone }: { msg: { text: string; n: number } | null; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [msg?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div role="status" className="cast-message">{msg && <span key={msg.n}>{msg.text}</span>}</div>;
}

import { useEffect, useRef, useState } from 'react';
import { resetCatalog } from '../catalog/load';
import { packSummary, parsePackFile } from '../catalog/pack';
import { deletePack, getPack, putPack } from '../catalog/pack-db';
import { useArmed } from './ui';

// The PHB pack built with `npm run pack`: status, import from a file, remove. Without it the app uses SRD data only.
export function PhbData() {
  const [status, setStatus] = useState('Checking…');
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [armed, tapRemove] = useArmed();
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = () => getPack().then((p) => { setLoaded(!!p); setStatus(p ? packSummary(p) : 'Not loaded (SRD only)'); });
  useEffect(() => { refresh(); }, []);

  const importPack = async (file: File | undefined) => {
    if (!file) return;
    let text: string;
    try { text = await file.text(); } catch { setMsg('That file could not be read. The current PHB data stays.'); return; }
    const r = parsePackFile(text);
    if (!r.ok) { setMsg(r.error + ' The current PHB data stays.'); return; }
    try {
      await putPack(r.entries);
      resetCatalog();
      setMsg(null);
      refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'The PHB data could not be stored.');
    }
  };
  const remove = async () => {
    try { await deletePack(); resetCatalog(); setMsg(null); refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : 'The PHB data could not be removed.'); }
  };

  return (
    <>
      <span className="label">PHB data</span>
      <span role="status" className="small">{status}</span>
      <div className="row gap-8">
        <button type="button" className="btn grow" style={{ padding: '0 10px' }} onClick={() => fileRef.current?.click()}>Import PHB data</button>
        {loaded && (
          <button type="button" className={armed ? 'btn remove-armed' : 'btn'} style={{ padding: '0 10px' }} onClick={() => tapRemove(remove)}
            aria-label={armed ? 'Tap again to remove the PHB data' : 'Remove the PHB data'}>{armed ? 'Remove?' : 'Remove'}</button>
        )}
        <input ref={fileRef} type="file" accept="application/json,.json" hidden
          onChange={(e) => { importPack(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <span role="status" className="small">{msg ?? 'On iPad, import inside the installed Home Screen app. Safari tabs keep separate storage.'}</span>
    </>
  );
}

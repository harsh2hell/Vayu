import { useState } from 'react';
import { Notice, Skeleton } from '../components/ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { formatIST } from '../lib/format';

const KIND = {
  OFFICIAL_BULLETIN: 'IMD bulletin',
  GDACS_ALERT: 'GDACS alert',
  JTWC_WARNING: 'JTWC warning',
  CAP_ALERT: 'Government CAP alert',
  VAYU_WARNING: 'VAYU operator warning',
};

const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;

function Block({ b }) {
  const [open, setOpen] = useState(false);
  return (
    <li id={`block-${b.height}`} className="relative grid gap-1 pb-6 pl-10">
      <span aria-hidden className="absolute left-[11px] top-7 h-full w-px bg-rule" />
      <span aria-hidden className="num absolute left-0 top-0.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-xs font-semibold text-paper">{b.height}</span>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="font-semibold">{b.title}</h3>
        <span className="text-sm text-ink-3">{KIND[b.kind] || b.kind}, sealed {formatIST(b.created_at)}</span>
      </div>
      <dl className="grid gap-x-4 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-3">Block hash</dt><dd className="break-all font-[ui-monospace,monospace] text-[13px]">{b.hash}</dd>
        <dt className="text-ink-3">Previous</dt><dd className="break-all font-[ui-monospace,monospace] text-[13px] text-ink-2">{short(b.prev_hash)}</dd>
      </dl>
      <button className="link w-fit text-sm" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? 'Hide sealed content' : 'Show sealed content'}
      </button>
      {open && <pre className="mt-1 max-h-72 overflow-auto rounded-md border border-rule bg-sheet p-3 text-[13px] leading-relaxed">{JSON.stringify(b.payload, null, 2)}</pre>}
    </li>
  );
}

export default function Ledger() {
  const { data, error } = useLive(() => api.ledger(100), { interval: 120000 });
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);

  const verify = async () => {
    setChecking(true);
    try { setCheck(await api.verifyLedger()); } catch (e) { setCheck({ error: e.message }); } finally { setChecking(false); }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-10">
      <header className="lg:sticky lg:top-24 lg:pt-2 lg:self-start">
        <h1 className="display text-[clamp(2rem,3.4vw,2.75rem)]">Warning ledger</h1>
        <p className="mt-4 leading-relaxed text-ink-2">
          Every official bulletin and alert VAYU receives, and every warning its operators issue, is sealed here as a
          block. Each block carries the fingerprint (SHA-256 hash) of its content and of the block before it, the way a
          blockchain does.
        </p>
        <p className="mt-3 leading-relaxed text-ink-2">
          If anyone later edits or deletes a past warning, every fingerprint after it stops matching. That makes it
          possible to prove what was announced, and when, after a disaster.
        </p>
        <button className="btn mt-6" onClick={verify} disabled={checking}>{checking ? 'Checking every block…' : 'Verify the whole chain'}</button>
        {check && (
          <div className="mt-4" aria-live="polite">
            {check.error ? <Notice tone="error" title="Could not run the check">{check.error}</Notice>
              : check.valid ? (
                <Notice title={`All ${check.blocks} blocks are intact`}>
                  Every fingerprint matches. Latest fingerprint: <span className="break-all font-[ui-monospace,monospace] text-[13px]">{check.head_hash}</span>
                </Notice>
              ) : (
                <Notice tone="error" title={`The chain is broken at block ${check.broken_at}`}>{check.problems.join('; ')}.</Notice>
              )}
          </div>
        )}
      </header>

      <div>
        {error && !data && <Notice tone="error" title="Could not load the ledger">{error.message}</Notice>}
        {!data ? <Skeleton className="h-64 w-full" /> : data.blocks.length === 0 ? (
          <Notice tone="empty" title="The ledger is empty">The first block is written when VAYU receives its first official bulletin.</Notice>
        ) : (
          <ol className="panel p-5 sm:p-7" aria-label="Ledger blocks, newest first">{data.blocks.map((b) => <Block key={b.height} b={b} />)}</ol>
        )}
      </div>
    </div>
  );
}

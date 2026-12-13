import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Notice, Section, Skeleton } from '../../components/ui';
import { api } from '../../lib/api';
import { useLive } from '../../lib/useLive';
import { formatIST } from '../../lib/format';
import { toPortalPath } from '../../utils/domain';

const LEVELS = [
  { id: 'WATCH', label: 'Watch', help: 'A system may affect the area in the next 72 hours.', color: '#EAB308' },
  { id: 'ALERT', label: 'Alert', help: 'Bad weather is likely in the next 48 hours.', color: '#F97316' },
  { id: 'WARNING', label: 'Warning', help: 'Bad weather is expected in the next 24 hours.', color: '#E11D48' },
  { id: 'EVACUATE', label: 'Evacuate', help: 'People in the named area must move to shelters now.', color: '#9F1239' },
];
const levelOf = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];

function WarningForm({ storms, onIssued }) {
  const [form, setForm] = useState({ storm: '', level: 'WATCH', area: '', message: '', issued_by: '' });
  const [state, setState] = useState({ busy: false, error: null, block: null });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: null, block: null });
    try {
      const block = await api.issueWarning({ ...form, storm: form.storm || 'GENERAL' });
      setState({ busy: false, error: null, block });
      setForm({ ...form, area: '', message: '' });
      onIssued();
    } catch (err) {
      setState({ busy: false, error: err.message, block: null });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5">
          <span className="font-medium">Storm</span>
          <select className="field" value={form.storm} onChange={set('storm')}>
            <option value="">Not tied to a storm</option>
            {storms.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5">
          <span className="font-medium">Your name and office</span>
          <input className="field" required minLength={2} value={form.issued_by} onChange={set('issued_by')} placeholder="e.g. Duty officer, SEOC Odisha" />
        </label>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">Warning level</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {LEVELS.map((l) => (
            <label key={l.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3.5 ${form.level === l.id ? 'border-sea bg-sea-wash/50' : 'border-rule bg-sheet hover:bg-paper'}`}
              style={form.level === l.id ? { boxShadow: `inset 4px 0 0 ${l.color}` } : undefined}>
              <input type="radio" name="level" value={l.id} checked={form.level === l.id} onChange={set('level')} className="mt-1 accent-sea" />
              <span><span className="font-semibold">{l.label}</span><span className="block text-sm text-ink-2">{l.help}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5">
        <span className="font-medium">Area</span>
        <input className="field" required minLength={2} value={form.area} onChange={set('area')} placeholder="Districts or coastline, e.g. Puri, Ganjam and Khordha" />
      </label>
      <label className="grid gap-1.5">
        <span className="font-medium">Message to the public</span>
        <textarea className="field min-h-32" required minLength={10} value={form.message} onChange={set('message')} placeholder="What will happen, when, and what people should do." />
      </label>
      <p className="text-sm text-ink-2">Issuing seals this warning into the ledger. It cannot be edited or withdrawn afterwards; to correct it, issue a new warning.</p>
      <button className="btn w-fit" disabled={state.busy}>{state.busy ? 'Sealing…' : 'Issue and seal warning'}</button>
      {state.error && <Notice tone="error" title="The warning was not issued">{state.error}</Notice>}
      {state.block && (
        <Notice title={`Warning issued and sealed as block ${state.block.height}`}>
          Fingerprint <span className="break-all font-[ui-monospace,monospace] text-[13px]">{state.block.hash}</span>
        </Notice>
      )}
    </form>
  );
}

export default function IssueWarning() {
  const overview = useLive(api.overview, { interval: 60000 });
  const ledger = useLive(() => api.ledger(200), { interval: 60000 });
  const issued = (ledger.data?.blocks || []).filter((b) => b.kind === 'VAYU_WARNING');

  return (
    <div className="grid gap-6">
      <header className="max-w-[68ch]">
        <h1 className="display text-[clamp(1.9rem,3vw,2.5rem)]">Issue a warning</h1>
        <p className="mt-3 text-lg text-ink-2">
          Write a warning for the public. VAYU seals it into the ledger with your account, so anyone can later prove
          what was said, when, and by whom.
        </p>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="panel p-5 sm:p-6"><WarningForm storms={overview.data?.storms || []} onIssued={ledger.reload} /></div>
        <Section title="Warnings issued from VAYU" aside={<Link className="link text-sm" to={toPortalPath('ledger')}>Ledger</Link>}>
          {!ledger.data ? <Skeleton className="h-20 w-full" /> : issued.length === 0 ? <p className="text-ink-2">No warnings issued yet.</p> : (
            <ul className="grid gap-4">
              {issued.slice(0, 12).map((b) => {
                const l = levelOf(b.payload.level);
                return (
                  <li key={b.height} className="border-l-4 pl-3" style={{ borderColor: l.color }}>
                    <p className="font-medium">{b.title}</p>
                    <p className="mt-0.5 text-[15px] text-ink-2">{b.payload.message}</p>
                    <p className="mt-0.5 text-sm text-ink-3">Block {b.height}, {b.payload.issued_by}, {formatIST(b.created_at)}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

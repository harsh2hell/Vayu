import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { CycloneGlyph } from './ui';
import { OfficerAccount, SignOutButton } from './auth/ClerkAuth';
import { hasClerk } from '../lib/session';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { timeAgo } from '../lib/format';
import { getWebsiteUrl, toPortalPath } from '../utils/domain';

const DASH_NAV = [
  { to: '', label: 'Overview', end: true },
  { to: 'issue', label: 'Issue a warning' },
  { to: 'ai', label: 'AI tools' },
  { to: 'ledger', label: 'Warning ledger' },
  { to: 'sources', label: 'Data sources' },
];

function Status() {
  const { data, error } = useLive(api.overview, { interval: 60000 });
  if (error && !data) return <p className="text-sm text-[#F2A49F]">Server unreachable</p>;
  if (!data) return <p className="text-sm text-[#A9BCC6]">Connecting…</p>;
  const ok = data.sources_online === data.sources_total;
  return (
    <p className="flex items-center gap-2 text-sm text-[#A9BCC6]">
      <span aria-hidden className={`h-2 w-2 rounded-full ${ok ? 'bg-[#5FBF86]' : 'bg-alert'}`} />
      {data.sources_online} of {data.sources_total} sources, {timeAgo(data.updated_at)}
    </p>
  );
}

function Nav({ onPick }) {
  const cls = ({ isActive }) =>
    `block rounded-md px-3 py-2 text-[15px] ${isActive ? 'bg-white/12 font-semibold text-white' : 'text-[#C7D4DB] hover:bg-white/6 hover:text-white'}`;
  return (
    <ul className="grid gap-0.5" onClick={onPick}>
      {DASH_NAV.map((n) => (
        <li key={n.label}><NavLink to={toPortalPath(n.to)} end={n.end} className={cls}>{n.label}</NavLink></li>
      ))}
    </ul>
  );
}

function Account() {
  return (
    <div className="grid gap-3 border-t border-white/12 pt-4 text-white">
      <OfficerAccount />
      <div className="flex items-center justify-between text-sm">
        <a className="text-[#C7D4DB] underline-offset-4 hover:text-white hover:underline" href={getWebsiteUrl()}>Public site</a>
        <SignOutButton className="text-[#C7D4DB] underline-offset-4 hover:text-white hover:underline">Sign out</SignOutButton>
      </div>
    </div>
  );
}

export default function DashboardLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <a href="#dash-main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[2000] focus:bg-sheet focus:px-3 focus:py-2">Skip to content</a>

      <aside className="sticky top-0 hidden h-screen flex-col gap-8 bg-ink px-4 py-6 lg:flex" aria-label="Dashboard">
        <Link to={toPortalPath('')} className="flex items-center gap-2.5 px-3 text-white">
          <CycloneGlyph size={24} color="#FFFFFF" />
          <span className="text-lg font-bold" style={{ fontStretch: '125%' }}>VAYU</span>
          <span className="ml-1 rounded bg-white/12 px-1.5 py-0.5 text-xs font-medium text-[#C7D4DB]">Officers</span>
        </Link>
        <nav aria-label="Dashboard sections"><Nav /></nav>
        <div className="mt-auto grid gap-4 px-1">
          <div className="px-2"><Status /></div>
          <Account />
        </div>
      </aside>

      <header className="sticky top-0 z-[1000] bg-ink text-white lg:hidden">
        <div className="flex items-center justify-between px-5 py-3">
          <Link to={toPortalPath('')} className="flex items-center gap-2">
            <CycloneGlyph size={22} color="#FFFFFF" />
            <span className="font-bold" style={{ fontStretch: '125%' }}>VAYU</span>
            <span className="rounded bg-white/12 px-1.5 py-0.5 text-xs text-[#C7D4DB]">Officers</span>
          </Link>
          <button className="rounded p-2" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="dash-mobile" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open && (
          <nav id="dash-mobile" className="grid gap-4 px-4 pb-5" aria-label="Dashboard sections">
            <Nav onPick={() => setOpen(false)} />
            <div className="px-2"><Status /></div>
            <Account />
          </nav>
        )}
      </header>

      <main id="dash-main" className="mx-auto w-full max-w-[1200px] px-5 pb-16 pt-8 lg:px-10 lg:pt-10">
        {!hasClerk() && (
          <p className="mb-8 rounded-md border border-[#E9D48A] bg-[#FBF0CC] px-4 py-2 text-[15px] text-[#6B5200]">
            Local session: sign-in is off because no Clerk key is set. Anyone using this computer can issue warnings.
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}

import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { BrainCircuit, Globe, LayoutDashboard, Link2, LogOut, Megaphone, Menu, RadioTower, X } from 'lucide-react';
import { Logo } from './ui';
import { OfficerAccount, SignOutButton } from './auth/ClerkAuth';
import { hasClerk } from '../lib/session';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { timeAgo } from '../lib/format';
import { getWebsiteUrl, toPortalPath } from '../utils/domain';

const DASH_NAV = [
  { to: '', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: 'issue', label: 'Issue a warning', icon: Megaphone },
  { to: 'ai', label: 'AI tools', icon: BrainCircuit },
  { to: 'ledger', label: 'Warning ledger', icon: Link2 },
  { to: 'sources', label: 'Data sources', icon: RadioTower },
];

function Status() {
  const { data, error } = useLive(api.overview, { interval: 60000 });
  if (error && !data) return <p className="text-sm font-medium text-alert-ink">Waking the server, retrying…</p>;
  if (!data) return <p className="text-sm text-ink-3">Connecting…</p>;
  const ok = data.sources_online === data.sources_total;
  return (
    <div className="rounded-xl border border-rule bg-paper px-3 py-2.5">
      <p className="flex items-center gap-2 text-[13px] font-semibold">
        <span aria-hidden className={`h-2 w-2 rounded-full ${ok ? 'live-dot bg-ok' : 'bg-alert'}`} />
        {ok ? 'All sources live' : `${data.sources_online} of ${data.sources_total} sources live`}
      </p>
      <p className="mt-0.5 pl-4 text-[13px] text-ink-3">Updated {timeAgo(data.updated_at)}</p>
    </div>
  );
}

function Nav({ onPick }) {
  const cls = ({ isActive }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] font-medium transition-colors ${isActive ? 'bg-sea-wash text-sea-deep' : 'text-ink-2 hover:bg-paper hover:text-ink'}`;
  return (
    <ul className="grid gap-0.5" onClick={onPick}>
      {DASH_NAV.map(({ to, label, icon: Icon, end }) => (
        <li key={label}>
          <NavLink to={toPortalPath(to)} end={end} className={cls}>
            <Icon size={18} strokeWidth={1.9} aria-hidden />{label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function Account() {
  return (
    <div className="grid gap-3 border-t border-rule pt-4">
      <OfficerAccount />
      <div className="grid grid-cols-2 gap-2 text-[13px] font-medium">
        <a className="flex items-center justify-center gap-1.5 rounded-lg border border-rule py-1.5 text-ink-2 hover:bg-paper hover:text-ink" href={getWebsiteUrl()}>
          <Globe size={14} aria-hidden />Public site
        </a>
        <SignOutButton className="flex items-center justify-center gap-1.5 rounded-lg border border-rule py-1.5 text-ink-2 hover:bg-paper hover:text-ink">
          <LogOut size={14} aria-hidden />Sign out
        </SignOutButton>
      </div>
    </div>
  );
}

export default function DashboardLayout() {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <a href="#dash-main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[2000] focus:bg-sheet focus:px-3 focus:py-2">Skip to content</a>

      <aside className="sticky top-0 hidden h-screen flex-col gap-7 border-r border-rule bg-sheet px-4 py-5 lg:flex" aria-label="Dashboard">
        <Link to={toPortalPath('')} className="px-2" aria-label="Dashboard home"><Logo tag="Officers" /></Link>
        <nav aria-label="Dashboard sections">
          <p className="mb-2 px-3 text-[13px] font-medium text-ink-3">Workspace</p>
          <Nav />
        </nav>
        <div className="mt-auto grid gap-4">
          <Status />
          <Account />
        </div>
      </aside>

      <header className="sticky top-0 z-[1000] border-b border-rule bg-sheet/90 backdrop-blur-xl lg:hidden">
        <div className="flex h-16 items-center justify-between px-5">
          <Link to={toPortalPath('')} aria-label="Dashboard home"><Logo tag="Officers" /></Link>
          <button className="rounded-lg p-2 hover:bg-paper" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="dash-mobile" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open && (
          <nav id="dash-mobile" className="grid gap-4 border-t border-rule px-4 py-4" aria-label="Dashboard sections">
            <Nav onPick={() => setOpen(false)} />
            <Status />
            <Account />
          </nav>
        )}
      </header>

      <main id="dash-main" className="mx-auto w-full max-w-[1240px] px-5 pb-16 pt-6 lg:px-10 lg:pt-8">
        {!hasClerk() && (
          <p className="mb-6 flex items-center gap-2 rounded-xl border border-[#F3DE95] bg-[#FEF6D8] px-4 py-2.5 text-sm text-[#7A5A00]">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-watch" />
            Local session: sign-in is off because no Clerk key is set. Anyone using this computer can issue warnings.
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}

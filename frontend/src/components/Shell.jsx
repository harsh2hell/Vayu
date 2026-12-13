import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { CycloneGlyph } from './ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { timeAgo } from '../lib/format';
import { IfOfficer } from './auth/ClerkAuth';
import { getAuthUrl, getDashboardUrl, isProductionDomain } from '../utils/domain';

const NAV = [
  { to: '/', label: 'Live situation', end: true },
  { to: '/storms', label: 'Storms' },
  { to: '/warnings', label: 'Warnings' },
  { to: '/ledger', label: 'Warning ledger' },
  { to: '/sources', label: 'Data sources' },
];

function SyncState() {
  const { data, error } = useLive(api.overview, { interval: 60000 });
  if (error && !data) return <span className="text-sm text-danger-ink">Server unreachable</span>;
  if (!data) return <span className="text-sm text-ink-3">Connecting…</span>;
  const ok = data.sources_online === data.sources_total;
  return (
    <Link to="/sources" className="flex items-center gap-2 text-sm text-ink-2 hover:text-ink">
      <span aria-hidden className={`h-2 w-2 rounded-full ${ok ? 'bg-ok' : 'bg-alert'}`} />
      {data.syncing ? 'Syncing sources' : `Updated ${timeAgo(data.updated_at)}`}
      <span className="sr-only">, {data.sources_online} of {data.sources_total} sources online</span>
    </Link>
  );
}

function SmartLink({ href, className, children }) {
  return /^https?:/.test(href)
    ? <a href={href} className={className}>{children}</a>
    : <Link to={href} className={className}>{children}</Link>;
}

// Officers see a way back to their dashboard; everyone else sees the sign-in link.
function OfficerLink({ className }) {
  const dash = getDashboardUrl();
  const login = isProductionDomain() ? getAuthUrl(dash) : '/login';
  return (
    <IfOfficer fallback={<SmartLink href={login} className={className}>Officer sign-in</SmartLink>}>
      <SmartLink href={dash} className={className}>Officer dashboard</SmartLink>
    </IfOfficer>
  );
}

export default function Shell() {
  const [open, setOpen] = useState(false);
  const linkClass = ({ isActive }) =>
    `block rounded px-2.5 py-1.5 text-[0.9375rem] ${isActive ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-paper-2 hover:text-ink'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[2000] focus:bg-sheet focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-[1000] border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center gap-6 px-5 py-3">
          <Link to="/" className="flex items-center gap-2.5" aria-label="VAYU home">
            <CycloneGlyph size={26} color="#0E2233" />
            <span className="text-xl font-bold" style={{ fontStretch: '125%' }}>VAYU</span>
          </Link>
          <nav className="hidden flex-1 lg:block" aria-label="Main">
            <ul className="flex gap-1">
              {NAV.map((n) => <li key={n.to}><NavLink to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink></li>)}
            </ul>
          </nav>
          <div className="ml-auto hidden items-center gap-4 lg:flex">
            <SyncState />
            <OfficerLink className="btn btn-quiet py-1.5" />
          </div>
          <button className="ml-auto rounded p-2 lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open && (
          <nav id="mobile-nav" className="border-t border-rule px-5 py-3 lg:hidden" aria-label="Main">
            <ul className="grid gap-1" onClick={() => setOpen(false)}>
              {NAV.map((n) => <li key={n.to}><NavLink to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink></li>)}
              <li><OfficerLink className="block rounded px-2.5 py-1.5 text-[0.9375rem] text-sea" /></li>
            </ul>
            <div className="mt-3"><SyncState /></div>
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 px-5 pb-16 pt-8">
        <Outlet />
      </main>

      <footer className="border-t border-rule">
        <div className="mx-auto grid max-w-[1280px] gap-4 px-5 py-8 text-sm text-ink-2 md:grid-cols-[1fr_auto]">
          <p className="max-w-[62ch]">
            VAYU gathers official cyclone information from the India Meteorological Department and other public
            sources, and adds AI analysis. In an emergency, follow instructions from IMD, NDMA and your district administration.
            Disaster helpline: <a className="link" href="tel:1078">1078</a>.
          </p>
          <p>Smart India Hackathon project</p>
        </div>
      </footer>
    </div>
  );
}

import { useState } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Logo } from './ui';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { timeAgo } from '../lib/format';
import { IfOfficer } from './auth/ClerkAuth';
import { getAuthUrl, getDashboardUrl, isProductionDomain } from '../utils/domain';

const NAV = [
  { to: '/', label: 'Live situation', end: true },
  { to: '/storms', label: 'Storms' },
  { to: '/warnings', label: 'Warnings' },
  { to: '/ledger', label: 'Ledger' },
  { to: '/sources', label: 'Sources' },
];

function SyncState() {
  const { data, error } = useLive(api.overview, { interval: 60000 });
  if (error && !data) return <span className="flex items-center gap-2 text-[13px] font-medium text-alert-ink"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-alert" />Waking server…</span>;
  if (!data) return <span className="text-sm text-ink-3">Connecting…</span>;
  const ok = data.sources_online === data.sources_total;
  return (
    <Link to="/sources" className="flex items-center gap-2 rounded-full border border-rule bg-sheet px-3 py-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
      <span aria-hidden className={`h-2 w-2 rounded-full ${ok ? 'live-dot bg-ok' : 'bg-alert'}`} />
      {data.syncing ? 'Syncing' : `Live, ${timeAgo(data.updated_at)}`}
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
      <SmartLink href={dash} className={className}>Open dashboard</SmartLink>
    </IfOfficer>
  );
}

const FOOTER = [
  ['Platform', [['Live situation', '/'], ['Storms', '/storms'], ['Warnings', '/warnings'], ['Warning ledger', '/ledger']]],
  ['Data', [['Data sources', '/sources'], ['IMD RSMC New Delhi', 'https://rsmcnewdelhi.imd.gov.in/'], ['NDMA SACHET', 'https://sachet.ndma.gov.in/'], ['GDACS', 'https://www.gdacs.org/']]],
];

export default function Shell() {
  const [open, setOpen] = useState(false);
  const linkClass = ({ isActive }) =>
    `block rounded-full px-3.5 py-1.5 text-[15px] font-medium transition-colors ${isActive ? 'bg-ink text-white' : 'text-ink-2 hover:bg-paper-2 hover:text-ink'}`;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[2000] focus:bg-sheet focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-[1000] border-b border-rule/80 bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-8 px-5">
          <Link to="/" aria-label="VAYU home"><Logo /></Link>
          <nav className="hidden flex-1 lg:block" aria-label="Main">
            <ul className="flex gap-1">
              {NAV.map((n) => <li key={n.to}><NavLink to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink></li>)}
            </ul>
          </nav>
          <div className="ml-auto hidden items-center gap-3 lg:flex">
            <SyncState />
            <OfficerLink className="btn py-2" />
          </div>
          <button className="ml-auto rounded-lg p-2 hover:bg-paper-2 lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open && (
          <nav id="mobile-nav" className="border-t border-rule bg-sheet px-5 py-4 lg:hidden" aria-label="Main">
            <ul className="grid gap-1" onClick={() => setOpen(false)}>
              {NAV.map((n) => <li key={n.to}><NavLink to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink></li>)}
            </ul>
            <div className="mt-4 flex items-center justify-between gap-3">
              <SyncState />
              <OfficerLink className="btn py-2" />
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="mx-auto w-full max-w-[1320px] flex-1 px-5 pb-20 pt-6">
        <Outlet />
      </main>

      <footer className="border-t border-rule bg-sheet">
        <div className="mx-auto grid max-w-[1320px] gap-10 px-5 py-12 md:grid-cols-[minmax(0,2fr)_1fr_1fr]">
          <div className="max-w-[46ch]">
            <Logo />
            <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
              AI-powered tropical cyclone intelligence for the Bay of Bengal and Arabian Sea. VAYU combines official
              IMD bulletins with global sources and seals every warning into a tamper-proof ledger.
            </p>
            <p className="mt-4 text-sm text-ink-3">
              In an emergency, follow IMD, NDMA and your district administration. Disaster helpline <a className="link" href="tel:1078">1078</a>.
            </p>
          </div>
          {FOOTER.map(([title, links]) => (
            <div key={title}>
              <h2 className="text-sm font-semibold">{title}</h2>
              <ul className="mt-3 grid gap-2 text-[15px] text-ink-2">
                {links.map(([label, href]) => (
                  <li key={label}>{href.startsWith('http')
                    ? <a className="hover:text-ink" href={href} target="_blank" rel="noreferrer">{label}</a>
                    : <Link className="hover:text-ink" to={href}>{label}</Link>}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-rule">
          <p className="mx-auto max-w-[1320px] px-5 py-5 text-sm text-ink-3">VAYU, a Smart India Hackathon project. AI/ML, cloud computing and blockchain.</p>
        </div>
      </footer>
    </div>
  );
}

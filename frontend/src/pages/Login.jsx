import { useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SignIn, SignUp, useUser } from '@clerk/clerk-react';
import ChartMap from '../components/ChartMap';
import { Logo, Skeleton } from '../components/ui';
import { AuthConfigurationNotice } from '../components/auth/ClerkAuth';
import { hasClerk, hasLocalSession, localSessionAllowed, startLocalSession } from '../lib/session';
import { clerkLightTheme } from '../utils/clerkTheme';
import { getDashboardUrl, getWebsiteUrl } from '../utils/domain';
import { api } from '../lib/api';
import { useLive } from '../lib/useLive';
import { formatIST, timeAgo } from '../lib/format';
import { situation } from '../lib/situation';

const CAN_DO = [
  ['Issue warnings', 'Each one is sealed into the public warning ledger and can never be quietly changed.'],
  ['Run the AI models', 'Find a storm centre and Dvorak pattern in a satellite image, and test the track model on past cyclones.'],
  ['Manage the data sources', 'See which government feeds are answering and fetch them again on demand.'],
];

function ClerkForm({ redirectTarget, signUp }) {
  const { isLoaded, isSignedIn } = useUser();
  useEffect(() => {
    if (isLoaded && isSignedIn) window.location.replace(redirectTarget);
  }, [isLoaded, isSignedIn, redirectTarget]);

  if (!isLoaded) return <div className="grid gap-3"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-2/3" /></div>;
  if (isSignedIn) return <p className="text-ink-2" role="status">You are signed in. Opening the dashboard…</p>;
  return signUp
    ? <SignUp appearance={clerkLightTheme} fallbackRedirectUrl={redirectTarget} signInUrl="/login" />
    : <SignIn appearance={clerkLightTheme} fallbackRedirectUrl={redirectTarget} signUpUrl="/sign-up" />;
}

function LocalForm({ redirectTarget }) {
  const navigate = useNavigate();
  const already = hasLocalSession();
  const go = () => {
    startLocalSession();
    if (/^https?:/.test(redirectTarget)) window.location.assign(redirectTarget);
    else navigate(redirectTarget, { replace: true });
  };
  return (
    <div className="grid gap-5">
      <div className="rounded-xl border border-[#F3DE95] bg-[#FEF6D8] px-4 py-3 text-[#7A5A00]">
        <p className="font-semibold">Sign-in is not set up on this computer</p>
        <p className="mt-1 text-[15px]">
          No Clerk key was found, so VAYU lets you in as a local duty officer. This works only on localhost;
          a deployed site always asks for a real account.
        </p>
      </div>
      <button type="button" className="btn w-full justify-center py-3" onClick={go}>
        {already ? 'Open the dashboard' : 'Continue as local duty officer'}
      </button>
    </div>
  );
}

function LivePanel() {
  const storms = useLive(api.storms, { interval: 60000 });
  const overview = useLive(api.overview, { interval: 60000 });
  const ledger = useLive(() => api.ledger(1), { interval: 120000 });
  const list = storms.data?.storms || [];
  const sit = storms.data ? situation(list, { syncing: storms.data.syncing }) : null;
  const o = overview.data;
  const blocks = ledger.data?.blocks?.[0] ? ledger.data.blocks[0].height + 1 : null;

  return (
    <aside className="relative m-3 hidden flex-col gap-8 overflow-hidden rounded-[28px] bg-night px-12 py-12 text-white lg:flex" aria-label="Live situation">
      <p className="flex w-fit items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[13px] font-medium text-[#CBD5E1]">
        <span aria-hidden className="live-dot h-2 w-2 rounded-full" style={{ background: sit?.tone === 'danger' ? '#E11D48' : sit?.tone === 'watch' ? '#EAB308' : '#22D3EE' }} />
        Right now over the North Indian Ocean, {formatIST(new Date(), { time: false })}
      </p>
      {sit
        ? <p className="display max-w-[22ch] text-[clamp(1.9rem,2.7vw,2.6rem)]">{sit.headline}</p>
        : <div className="grid gap-3"><span className="h-10 w-full animate-pulse rounded bg-white/10" /><span className="h-10 w-2/3 animate-pulse rounded bg-white/10" /></div>}

      <div className="overflow-hidden rounded-2xl ring-1 ring-white/10">
        <ChartMap storms={list} height={430} theme="dark" frame="" label="Map of current and recent storms" />
      </div>

      <dl className="mt-auto grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <dt className="text-[13px] text-[#94A3B8]">Sources answering</dt>
          <dd className="num mt-1 font-display text-2xl font-semibold">{o ? `${o.sources_online} of ${o.sources_total}` : '…'}</dd>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <dt className="text-[13px] text-[#94A3B8]">Sealed ledger records</dt>
          <dd className="num mt-1 font-display text-2xl font-semibold">{blocks ?? '…'}</dd>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <dt className="text-[13px] text-[#94A3B8]">Last update</dt>
          <dd className="mt-1 font-display text-2xl font-semibold">{o?.updated_at ? timeAgo(o.updated_at) : '…'}</dd>
        </div>
      </dl>
    </aside>
  );
}

export default function Login({ initialMode }) {
  const [params] = useSearchParams();
  const location = useLocation();
  const redirectTarget = params.get('redirect_url') || getDashboardUrl();
  const signUp = initialMode === 'signUp' || location.pathname === '/sign-up';

  if (!hasClerk() && !localSessionAllowed()) return <AuthConfigurationNotice />;

  return (
    <div className="grid min-h-screen bg-sheet lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12 lg:px-16">
        <header className="flex items-center justify-between">
          <a href={getWebsiteUrl()} aria-label="VAYU home"><Logo /></a>
          <a href={getWebsiteUrl()} className="link text-[15px]">Back to the live situation</a>
        </header>

        <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-12">
          <h1 className="display text-[clamp(2.25rem,3.6vw,2.9rem)]">{signUp ? 'Request officer access' : 'Officer sign-in'}</h1>
          <p className="mt-3 text-lg text-ink-2">
            For IMD, NDMA and state disaster management staff. The public site stays open to everyone.
          </p>

          <div className="mt-8">
            {hasClerk() ? <ClerkForm redirectTarget={redirectTarget} signUp={signUp} /> : <LocalForm redirectTarget={redirectTarget} />}
          </div>

          <div className="mt-10 rounded-2xl border border-rule bg-paper p-5">
            <h2 className="font-semibold">Once signed in you can</h2>
            <dl className="mt-3 grid gap-3">
              {CAN_DO.map(([t, d]) => (
                <div key={t}>
                  <dt className="font-medium">{t}</dt>
                  <dd className="text-[15px] text-ink-2">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </main>

        <footer className="text-sm text-ink-3">
          In an emergency, call the disaster helpline <a className="link" href="tel:1078">1078</a>.{' '}
          <a className="link" href={getWebsiteUrl('/sources')}>Where VAYU gets its data</a>
        </footer>
      </div>
      <LivePanel />
    </div>
  );
}

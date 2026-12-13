import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, useClerk, useUser } from '@clerk/clerk-react';
import { getAuthUrl, getWebsiteUrl, isProductionDomain } from '../../utils/domain';
import { endLocalSession, hasClerk, hasLocalSession, localSessionAllowed } from '../../lib/session';
import { CycloneGlyph } from '../ui';

function Waiting({ children }) {
  return (
    <div className="grid min-h-screen place-items-center bg-paper text-ink-2" role="status">
      <span className="flex items-center gap-3"><CycloneGlyph size={22} color="#2E5BFF" spin />{children}</span>
    </div>
  );
}

/** Shown in production when the site was deployed without a Clerk key. */
export function AuthConfigurationNotice() {
  return (
    <div className="grid min-h-screen place-items-center bg-paper px-5">
      <div className="max-w-[52ch]">
        <CycloneGlyph size={30} color="#0A1222" />
        <h1 className="display mt-5 text-3xl">Officer sign-in is not set up</h1>
        <p className="mt-3 text-ink-2">
          This copy of VAYU was deployed without a Clerk key, so nobody can sign in to the dashboard.
          Set <code className="rounded bg-paper-2 px-1">VITE_CLERK_PUBLISHABLE_KEY</code> on the frontend
          and <code className="rounded bg-paper-2 px-1">CLERK_ISSUER</code> on the backend, then redeploy.
        </p>
        <a className="link mt-6 inline-block" href={getWebsiteUrl()}>Go to the live situation</a>
      </div>
    </div>
  );
}

function ClerkGate({ children }) {
  const location = useLocation();
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (isLoaded && !isSignedIn && isProductionDomain()) window.location.replace(getAuthUrl(window.location.href));
  }, [isLoaded, isSignedIn]);

  if (!isLoaded) return <Waiting>Checking your sign-in…</Waiting>;
  if (!isSignedIn) {
    if (isProductionDomain()) return <Waiting>Taking you to sign-in…</Waiting>;
    return <Navigate to={`/login?redirect_url=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return children;
}

/** Dashboard pages render only for a signed-in officer. */
export function ProtectedRoute({ children }) {
  const location = useLocation();
  if (hasClerk()) return <ClerkGate>{children}</ClerkGate>;
  if (!localSessionAllowed()) return <AuthConfigurationNotice />;
  if (!hasLocalSession()) {
    return <Navigate to={`/login?redirect_url=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return children;
}

const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'O';

function Person({ name, detail, imageUrl }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {imageUrl
        ? <img src={imageUrl} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover" />
        : <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sea text-sm font-semibold text-white">{initials(name)}</span>}
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{name}</span>
        <span className="block truncate text-[13px] opacity-70">{detail}</span>
      </span>
    </div>
  );
}

function ClerkPerson() {
  const { user } = useUser();
  if (!user) return null;
  const email = user.primaryEmailAddress?.emailAddress || '';
  const name = user.fullName || user.username || email.split('@')[0] || 'Officer';
  return <Person name={name} detail={email} imageUrl={user.imageUrl} />;
}

export function OfficerAccount() {
  return hasClerk() ? <ClerkPerson /> : <Person name="Local duty officer" detail="Sign-in is off on this computer" />;
}

function ClerkSignOut({ className, children }) {
  const { signOut } = useClerk();
  return <button type="button" className={className} onClick={() => signOut({ redirectUrl: getWebsiteUrl() })}>{children}</button>;
}

export function SignOutButton({ className, children }) {
  if (hasClerk()) return <ClerkSignOut className={className}>{children}</ClerkSignOut>;
  return (
    <button type="button" className={className} onClick={() => { endLocalSession(); window.location.assign(getWebsiteUrl()); }}>
      {children}
    </button>
  );
}

/** True when the visitor already has a dashboard session (used by the public header). */
function ClerkSignedIn({ children, fallback }) {
  const { isSignedIn } = useAuth();
  return isSignedIn ? children : fallback;
}
export function IfOfficer({ children, fallback = null }) {
  if (hasClerk()) return <ClerkSignedIn fallback={fallback}>{children}</ClerkSignedIn>;
  return hasLocalSession() ? children : fallback;
}

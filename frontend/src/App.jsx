import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Shell from './components/Shell';
import { ProtectedRoute } from './components/auth/ClerkAuth';
import { isAuthSubdomain, isPortalSubdomain, isStatusSubdomain } from './utils/domain';
import Home from './pages/Home';

const Storms = lazy(() => import('./pages/Storms'));
const StormDetail = lazy(() => import('./pages/StormDetail'));
const Warnings = lazy(() => import('./pages/Warnings'));
const Ledger = lazy(() => import('./pages/Ledger'));
const Sources = lazy(() => import('./pages/Sources'));
const Login = lazy(() => import('./pages/Login'));
const DashboardLayout = lazy(() => import('./components/DashboardLayout'));
const Overview = lazy(() => import('./pages/dashboard/Overview'));
const IssueWarning = lazy(() => import('./pages/dashboard/IssueWarning'));
const AiTools = lazy(() => import('./pages/dashboard/AiTools'));

function Loading() {
  return <p className="px-5 py-10 text-ink-3" role="status">Loading…</p>;
}

// Officer dashboard: at /dashboard on the main site, at the root on portal.vayusat.live.
function dashboardRoutes(path) {
  return (
    <Route path={path} element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
      <Route index element={<Overview />} />
      <Route path="issue" element={<IssueWarning />} />
      <Route path="ai" element={<AiTools />} />
      <Route path="ledger" element={<Ledger />} />
      <Route path="sources" element={<Sources officer />} />
      <Route path="*" element={<NotFound />} />
    </Route>
  );
}

export default function App() {
  if (isAuthSubdomain()) {
    return (
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/sign-up" element={<Login initialMode="signUp" />} />
          <Route path="*" element={<Login />} />
        </Routes>
      </Suspense>
    );
  }

  if (isPortalSubdomain()) {
    return (
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/sign-up" element={<Login initialMode="signUp" />} />
          {dashboardRoutes('/')}
        </Routes>
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route path="sign-up" element={<Login initialMode="signUp" />} />
        {dashboardRoutes('dashboard')}
        <Route element={<Shell />}>
          {isStatusSubdomain() ? <Route index element={<Sources />} /> : <Route index element={<Home />} />}
          <Route path="storms" element={<Storms />} />
          <Route path="storms/:id" element={<StormDetail />} />
          <Route path="warnings" element={<Warnings />} />
          <Route path="ledger" element={<Ledger />} />
          <Route path="sources" element={<Sources />} />
          {/* Old addresses */}
          <Route path="ops" element={<Navigate to="/dashboard" replace />} />
          <Route path="ai" element={<Navigate to="/dashboard/ai" replace />} />
          <Route path="trajectory" element={<Navigate to="/dashboard/ai" replace />} />
          <Route path="detection" element={<Navigate to="/dashboard/ai" replace />} />
          <Route path="alerts" element={<Navigate to="/warnings" replace />} />
          <Route path="bulletin" element={<Navigate to="/warnings" replace />} />
          <Route path="status" element={<Navigate to="/sources" replace />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

function NotFound() {
  return (
    <div className="max-w-[60ch]">
      <h1 className="display text-4xl">This page does not exist</h1>
      <p className="mt-3 text-ink-2">The address may be from an older version of VAYU. Go to the <a className="link" href="/">live situation</a> instead.</p>
    </div>
  );
}

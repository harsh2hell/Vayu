import { isProductionDomain } from '../utils/domain';

// Who may open the officer dashboard on this copy of VAYU.
export const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '';
export const hasClerk = () => Boolean(CLERK_PUBLISHABLE_KEY);

const LOCAL_KEY = 'vayu_local_officer';

/** Without a Clerk key, sign-in only works on a developer's own computer. */
export const localSessionAllowed = () => !hasClerk() && !isProductionDomain();
export const hasLocalSession = () => {
  try { return localSessionAllowed() && localStorage.getItem(LOCAL_KEY) === 'true'; } catch { return false; }
};
export const startLocalSession = () => { try { localStorage.setItem(LOCAL_KEY, 'true'); } catch { /* storage blocked */ } };
export const endLocalSession = () => { try { localStorage.removeItem(LOCAL_KEY); } catch { /* storage blocked */ } };


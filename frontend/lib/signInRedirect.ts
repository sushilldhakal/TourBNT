import { canAccessDashboard, signedInHome } from '@tourbnt/shared';

/**
 * Where to go after signing in: the page that asked for it (?redirect=), else the person's own home.
 * Only paths on this site count (browsers drop tabs and newlines, so "/<tab>/evil.com" would be another site), and a traveller sent from the dashboard gets their account page instead.
 */
export function afterSignIn(role: string | null | undefined, redirect: string | null): string {
    const onThisSite = !!redirect && /^\/(?![/\\])/.test(redirect) && !/[\u0000-\u001f]/.test(redirect) && !redirect.startsWith('/auth/');
    if (!onThisSite || (redirect.startsWith('/dashboard') && !canAccessDashboard(role ?? null))) return signedInHome(role);
    return redirect;
}

/** The login (or sign-up) link that brings the visitor back to `path`. */
export const signInLink = (path: string, form?: 'signup'): string =>
    `/auth/login?${form ? `form=${form}&` : ''}redirect=${encodeURIComponent(path)}`;

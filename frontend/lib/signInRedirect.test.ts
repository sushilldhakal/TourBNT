import { afterSignIn, signInLink } from './signInRedirect';

describe('afterSignIn', () => {
    it('returns to the page that asked for a sign-in', () => {
        expect(afterSignIn('user', '/tours/1?tab=reviews')).toBe('/tours/1?tab=reviews');
        expect(afterSignIn('seller', '/dashboard/tours')).toBe('/dashboard/tours');
        expect(new URLSearchParams(signInLink('/blog/1?a=b&c=d', 'signup').split('?')[1]).get('redirect')).toBe('/blog/1?a=b&c=d');
    });

    it('falls back to the person’s home', () => {
        expect(afterSignIn('user', null)).toBe('/account');
        expect(afterSignIn('user', '/dashboard/tours')).toBe('/account');
        expect(afterSignIn('admin', '/auth/login')).toBe('/dashboard');
    });

    it('never leaves the site', () => {
        expect(afterSignIn('user', '/\t/evil.example')).toBe(afterSignIn('user', null));
        for (const url of ['https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)']) expect(afterSignIn('user', url)).toBe('/account');
    });
});

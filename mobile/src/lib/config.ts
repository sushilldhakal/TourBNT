const trim = (url: string) => url.replace(/\/+$/, '');

export const API_URL = `${trim(process.env.EXPO_PUBLIC_API_URL || 'https://tourbnt.com')}/api/v1`;
export const SITE_URL = trim(process.env.EXPO_PUBLIC_SITE_URL || 'https://tourbnt.com');
export const TURNSTILE_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || '';

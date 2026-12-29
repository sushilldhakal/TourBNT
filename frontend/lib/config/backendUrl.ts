/** API address for code that runs while the site is being built. The browser uses NEXT_PUBLIC_BACKEND_URL. */
export const SERVER_BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

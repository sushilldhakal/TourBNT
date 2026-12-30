/** API address for code that runs while the site is being built. The browser uses NEXT_PUBLIC_BACKEND_URL.
 *  BUILD_API_URL: where the build machine reaches the API, if not there. */
export const SERVER_BACKEND_URL = process.env.BUILD_API_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000';

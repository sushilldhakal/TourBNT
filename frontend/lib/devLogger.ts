/** Dev-only logger. Does nothing in production. */
export function devLog(tag: string, message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV === 'development') console.debug(`[${tag}] ${message}`, meta ?? '');
}

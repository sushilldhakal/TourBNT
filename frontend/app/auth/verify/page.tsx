import { redirect } from "next/navigation";

/** The login page checks the emailed verification token. */
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
    const { token } = await searchParams;
    redirect(typeof token === 'string' && token ? `/auth/login?token=${encodeURIComponent(token)}` : '/auth/login');
}

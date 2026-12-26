import { redirect } from 'next/navigation';

/** Old address. It showed made-up sample data as a confirmed booking; the real booking is at /booking/:id. */
export default async function BookingConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    redirect(`/booking/${encodeURIComponent(id)}`);
}

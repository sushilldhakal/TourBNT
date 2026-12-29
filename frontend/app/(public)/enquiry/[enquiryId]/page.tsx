'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { MessageCircle, Loader2, ArrowLeft } from 'lucide-react';
import {
    getConversation,
    getConversationMessages,
    sendConversationMessage,
    type Conversation,
    type ConversationMessage,
} from '@/lib/api/conversations';
import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { StatusPill } from '@/components/common/StatusPill';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';

export default function SingleEnquiryPage() {
    const params = useParams();
    const enquiryId = typeof params.enquiryId === 'string' ? params.enquiryId : '';
    const [conversation, setConversation] = useState<Conversation | null>(null);
    const [messages, setMessages] = useState<ConversationMessage[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reply, setReply] = useState('');
    const [isSending, setIsSending] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (!enquiryId) return;
        let cancelled = false;
        getConversation(enquiryId)
            .then((c) => {
                if (cancelled) return;
                setConversation(c);
                return getConversationMessages(enquiryId);
            })
            .then((msgs) => {
                if (!cancelled) setMessages(msgs ?? []);
            })
            .catch(() => {
                if (!cancelled) setError('Enquiry not found or you don’t have access.');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [enquiryId]);

    const handleSendReply = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!enquiryId || !reply.trim() || !conversation) return;

        try {
            setIsSending(true);
            const updatedMessages = await sendConversationMessage(enquiryId, reply.trim());
            if (Array.isArray(updatedMessages) && updatedMessages.length > 0) {
                setMessages(updatedMessages);
            } else {
                // Fallback: append optimistic reply if API returns empty
                setMessages((prev) => [
                    ...prev,
                    {
                        id: String(Date.now()),
                        conversationId: enquiryId,
                        role: 'customer',
                        content: reply.trim(),
                        createdAt: new Date().toISOString(),
                    },
                ]);
            }
            setReply('');
            toast({
                title: 'Reply sent',
                description: 'Your message has been added to this enquiry.',
            });
        } catch (err) {
            toast({
                title: 'Failed to send reply',
                description:
                    err instanceof Error ? err.message : 'Something went wrong while sending your reply.',
                variant: 'destructive',
            });
        } finally {
            setIsSending(false);
        }
    };

    const statusBadge = useMemo(() => {
        if (!conversation) return null;
        const label =
            conversation.status === 'open'
                ? 'Open'
                : conversation.status === 'replied'
                ? 'Replied'
                : 'Closed';
        return <StatusPill status={conversation.status} label={label} />;
    }, [conversation]);

    if (loading) return <PageBody><LoadingState>Loading enquiry…</LoadingState></PageBody>;

    if (error || !conversation) {
        return (
            <PageBody>
                <EmptyState icon={MessageCircle} title="Enquiry not found" text={error ?? 'This enquiry could not be found or you do not have access.'}>
                    <Button asChild><Link href="/enquiry">Back to enquiries</Link></Button>
                </EmptyState>
            </PageBody>
        );
    }

    const createdAtLabel = new Date(conversation.createdAt).toLocaleString();
    const tour = conversation.tourId;
    const tourCode = tour?.code;
    const tourSlug = tour?.slug ?? tour?.id;
    const isTourEnquiry = conversation.type === 'enquiry' && !!tour;

    return (
        <>
            <PageBanner title="Enquiry" crumbs={[{ label: 'My Enquiries', href: '/enquiry' }, { label: conversation.subject }]} />
            <PageBody>
                    {/* Meta + thread */}
                    <Card className="mx-auto max-w-4xl overflow-hidden rounded-xl py-0 shadow-none">
                        <CardHeader className="space-y-3 pb-3 bg-secondary/60 pt-6">
                            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                                <div className="space-y-1">
                                    <CardTitle className="flex items-center gap-2 text-xl sm:text-2xl">
                                        <MessageCircle className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <span className="line-clamp-2">{conversation.subject}</span>
                                    </CardTitle>
                                    <CardDescription className="text-sm text-muted-foreground">
                                        {createdAtLabel}
                                        {isTourEnquiry && tourCode && ` · Code: ${tourCode}`}
                                    </CardDescription>
                                </div>
                                <div className="flex flex-col items-start sm:items-end gap-2">
                                    {statusBadge}
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="gap-2"
                                        >
                                            <Link href="/enquiry">
                                                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                                Back to enquiries
                                            </Link>
                                        </Button>
                                        {tourSlug && (
                                            <Button
                                                asChild
                                                size="sm"
                                                className="gap-2"
                                            >
                                                <Link href={`/tours/${tourSlug}`}>
                                                    View tour
                                                </Link>
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </CardHeader>

                        <CardContent className="space-y-5">
                            {messages.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    No messages yet. When our team responds, the conversation will appear
                                    here.
                                </p>
                            ) : (
                                <div className="max-h-[60vh] overflow-y-auto pr-1 space-y-4">
                                    {messages.map((m) => {
                                        const id =
                                            (m as { id?: string }).id ??
                                            (m as { _id?: string })._id ??
                                            '';
                                        const isSupport = m.role === 'support';
                                        const label = isSupport ? 'Support' : 'You';

                                        const alignmentClass = isSupport ? 'justify-start' : 'justify-end';
                                        const bubbleColorClass = isSupport
                                            ? 'bg-muted text-foreground'
                                            : 'bg-primary text-primary-foreground';

                                        return (
                                            <div key={id} className={`flex ${alignmentClass}`}>
                                                <div
                                                    className={`max-w-[75%] rounded-2xl px-4 py-3 ${bubbleColorClass}`}
                                                >
                                                    <div
                                                        className={`mb-1 flex gap-1 text-xs ${
                                                            isSupport
                                                                ? 'justify-start text-left'
                                                                : 'justify-end text-right'
                                                        }`}
                                                    >
                                                        <span
                                                            className={
                                                                'font-medium ' +
                                                                (isSupport
                                                                    ? 'text-muted-foreground'
                                                                    : 'text-primary-foreground')
                                                            }
                                                        >
                                                            {label}
                                                        </span>
                                                        <span
                                                            className={
                                                                isSupport
                                                                    ? 'text-muted-foreground/90'
                                                                    : 'text-primary-foreground/80'
                                                            }
                                                        >
                                                            {new Date(m.createdAt).toLocaleString()}
                                                        </span>
                                                    </div>
                                                    <p className="whitespace-pre-wrap leading-relaxed">
                                                        {m.content}
                                                    </p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>

                        {/* Reply section */}
                        <CardFooter className="border-t bg-muted/20 px-4 py-4 sm:px-6 sm:py-5">
                            <form
                                onSubmit={handleSendReply}
                                className="flex flex-col gap-3 w-full"
                                aria-label="Reply to this enquiry"
                            >
                                <label
                                    htmlFor="reply"
                                    className="font-semibold"
                                >
                                    Add a reply
                                </label>
                                <Textarea
                                    id="reply"
                                    placeholder="Write your reply here…"
                                    value={reply}
                                    onChange={(e) => setReply(e.target.value)}
                                    rows={4}
                                    className="text-base"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p className="max-w-md text-sm text-muted-foreground">
                                        Replies are sent to our support team and attached to this enquiry.
                                        You&apos;ll see their responses in this thread.
                                    </p>
                                    <Button
                                        type="submit"
                                        size="lg"
                                        disabled={isSending || !reply.trim()}
                                        className="min-w-[120px]"
                                        aria-label="Send reply"
                                    >
                                        {isSending ? (
                                            <>
                                                <Loader2
                                                    className="h-4 w-4 mr-2 animate-spin"
                                                    aria-hidden="true"
                                                />
                                                Sending…
                                            </>
                                        ) : (
                                            <>
                                                <MessageCircle
                                                    className="h-4 w-4 mr-2"
                                                    aria-hidden="true"
                                                />
                                                Send reply
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </form>
                        </CardFooter>
                    </Card>
            </PageBody>
        </>
    );
}

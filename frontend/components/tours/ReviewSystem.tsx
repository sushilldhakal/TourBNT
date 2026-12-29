'use client';

import { signInLink } from '@/lib/signInRedirect';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTourReviews } from '@/lib/queries';
import { Star, ThumbsUp, Eye, MessageCircle, MessageSquareQuote, Send } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { getReviewEligibility, addReview, addReviewReply, likeReview, likeReply, incrementReplyView } from '@/lib/api/reviews';
import { apiErrorMessage } from '@/lib/api/apiClient';
import { Review, Reply } from '@/types/types';
import { SectionHeading } from '@/components/common/SectionHeading';
import { RatingStars } from '@/components/home/RatingStars';
import { cn } from '@/lib/utils';

interface ReviewSystemProps {
    tourId: string;
    initialReviews?: Review[];
}

export function ReviewSystem({ tourId, initialReviews }: ReviewSystemProps) {
    const { data: reviewsData, refetch } = useTourReviews(tourId, 'approved', !!tourId);
    const reviews =
        (reviewsData as { data?: { reviews?: Review[] }; reviews?: Review[] })?.data?.reviews ??
        (reviewsData as { reviews?: Review[] })?.reviews ??
        initialReviews ??
        [];

    return (
        <section className="scroll-mt-24 space-y-5 rounded-xl border bg-card p-4 sm:p-6" id="reviews" aria-labelledby="reviews-heading">
            <SectionHeading icon={MessageSquareQuote} id="reviews-heading">Reviews</SectionHeading>

            <ReviewSummary ratings={reviews.map((review: Review) => review.rating)} />

            {/* Review form: only for travellers who have taken the trip */}
            <ReviewFormGate tourId={tourId} onSuccess={refetch} />

            {/* Reviews list */}
            <div className="space-y-4 sm:space-y-6" role="list" aria-label="Tour reviews">
                {reviews.length === 0 ? (
                    <p className="text-sm sm:text-base text-muted-foreground text-center py-6 sm:py-8" role="status">
                        No reviews yet. Be the first to review this tour!
                    </p>
                ) : (
                    reviews.map((review: Review) => (
                        <ReviewCard
                            key={review.id}
                            review={review}
                            tourId={tourId}
                            onUpdate={refetch}
                        />
                    ))
                )}
            </div>
        </section>
    );
}

/** The average and how many reviews gave each number of stars. */
function ReviewSummary({ ratings }: { ratings: number[] }) {
    if (ratings.length === 0) return null;
    const average = ratings.reduce((sum, r) => sum + r, 0) / ratings.length;
    return (
        <div className="flex flex-col gap-5 rounded-xl bg-secondary/60 p-5 sm:flex-row sm:items-center sm:gap-8">
            <div className="shrink-0">
                <p className="text-4xl font-bold leading-none">{average.toFixed(1)}<span className="text-lg font-medium text-muted-foreground"> / 5</span></p>
                <div className="mt-2"><RatingStars rating={average} count={ratings.length} showValue={false} /></div>
            </div>
            <ul className="w-full space-y-1.5" aria-label="Reviews by number of stars">
                {[5, 4, 3, 2, 1].map((stars) => {
                    const count = ratings.filter((r) => Math.round(r) === stars).length;
                    return (
                        <li key={stars} className="flex items-center gap-3 text-sm" aria-label={`${stars} stars: ${count}`}>
                            <span className="w-3 tabular-nums">{stars}</span>
                            <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted-foreground/20">
                                <span className="block h-full rounded-full bg-primary" style={{ width: `${(count / ratings.length) * 100}%` }} />
                            </span>
                            <span className="w-6 text-right tabular-nums text-muted-foreground">{count}</span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/** Shows the review form to travellers who may review, and an explanation to everyone else. */
function ReviewFormGate({ tourId, onSuccess }: { tourId: string; onSuccess: () => void }) {
    const { data, isLoading } = useQuery({
        queryKey: ['review-eligibility', tourId],
        queryFn: () => getReviewEligibility(tourId),
        staleTime: 60_000,
    });

    if (isLoading) return null;
    if (data?.canReview) return <ReviewForm tourId={tourId} onSuccess={onSuccess} />;
    return (
        <Card className="py-0">
            <CardContent className="px-4 py-4 text-sm text-muted-foreground">
                {data?.message ?? 'Only travellers who booked this tour can review it.'}
                {data?.reason === 'not_signed_in' && (
                    <> <Link href={signInLink(`/tours/${tourId}`)} className="text-primary underline-offset-4 hover:underline">Sign in</Link></>
                )}
            </CardContent>
        </Card>
    );
}

interface ReviewFormProps {
    tourId: string;
    onSuccess: () => void;
}

function ReviewForm({ tourId, onSuccess }: ReviewFormProps) {
    const [rating, setRating] = useState(5);
    const [comment, setComment] = useState('');
    const [hoveredRating, setHoveredRating] = useState(0);

    const addReviewMutation = useMutation({
        mutationFn: () => addReview(tourId, rating, comment),
        onSuccess: () => {
            toast({
                title: 'Review submitted',
                description: 'Your review has been submitted for approval.',
                variant: 'default',
            });
            setComment('');
            setRating(5);
            onSuccess();
        },
        onError: (error) => {
            toast({
                title: 'Error',
                description: apiErrorMessage(error, 'Failed to submit review. Please try again.'),
                variant: 'destructive',
            });
        },
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!comment.trim()) {
            toast({
                title: 'Error',
                description: 'Please write a comment for your review.',
                variant: 'destructive',
            });
            return;
        }
        addReviewMutation.mutate();
    };

    return (
        <Card>
            <CardContent className="pt-4 sm:pt-6 px-3 sm:px-6">
                <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4" aria-label="Submit a review">
                    <div>
                        <label id="rating-label" className="text-sm font-medium mb-2 block">Your Rating</label>
                        <div className="flex gap-1 sm:gap-2" role="radiogroup" aria-labelledby="rating-label" aria-required="true">
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    role="radio"
                                    aria-checked={rating === star}
                                    onClick={() => setRating(star)}
                                    onMouseEnter={() => setHoveredRating(star)}
                                    onMouseLeave={() => setHoveredRating(0)}
                                    className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded p-1 min-h-[44px] min-w-[44px] flex items-center justify-center"
                                    aria-label={`Rate ${star} star${star !== 1 ? 's' : ''}`}
                                >
                                    <Star
                                        className={cn(
                                            'h-6 w-6 sm:h-8 sm:w-8 transition-colors',
                                            star <= (hoveredRating || rating)
                                                ? 'fill-yellow-400 text-yellow-400'
                                                : 'text-muted-foreground/40'
                                        )}
                                        aria-hidden="true"
                                    />
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="comment" className="text-sm font-medium mb-2 block">
                            Your Review
                        </label>
                        <Textarea
                            id="comment"
                            placeholder="Share your experience with this tour..."
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            rows={4}
                            required
                            className="text-sm sm:text-base"
                        />
                    </div>

                    <Button
                        type="submit"
                        disabled={addReviewMutation.isPending}
                        className="min-h-[44px] text-sm sm:text-base"
                    >
                        {addReviewMutation.isPending ? 'Submitting...' : 'Submit Review'}
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
}

interface ReviewCardProps {
    review: Review;
    tourId: string;
    onUpdate: () => void;
}

function ReviewCard({ review, tourId, onUpdate }: ReviewCardProps) {
    const [showReplyForm, setShowReplyForm] = useState(false);

    const likeReviewMutation = useMutation({
        mutationFn: () => likeReview(tourId, review.id),
        onSuccess: () => {
            onUpdate();
        },
        onError: (error) => {
            toast({ title: 'Like not saved', description: apiErrorMessage(error, 'Please try again.'), variant: 'destructive' });
        },
    });

    const handleLike = () => {
        likeReviewMutation.mutate();
    };

    const userName = review.user?.name || review.name || 'Anonymous';
    const userAvatar = review.user?.avatar ?? undefined;
    const initials = userName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return (
        <article className="border-b pb-4 sm:pb-6 last:border-b-0" role="listitem">
            <div className="flex gap-3 sm:gap-4">
                <Avatar className="h-8 w-8 sm:h-10 sm:w-10 shrink-0">
                    {userAvatar && <AvatarImage src={userAvatar} alt={`${userName}'s avatar`} />}
                    <AvatarFallback className="text-sm">{initials}</AvatarFallback>
                </Avatar>

                <div className="flex-1 space-y-2 sm:space-y-3 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-semibold text-sm sm:text-base">{userName}</h4>
                                {review.status === 'pending' && (
                                    <Badge variant="secondary" className="text-xs" role="status">Pending Approval</Badge>
                                )}
                            </div>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <div className="flex" role="img" aria-label={`${review.rating} out of 5 stars`}>
                                    {[1, 2, 3, 4, 5].map((star) => (
                                        <Star
                                            key={star}
                                            className={cn(
                                                'h-3 w-3 sm:h-4 sm:w-4',
                                                star <= review.rating
                                                    ? 'fill-yellow-400 text-yellow-400'
                                                    : 'text-muted-foreground/40'
                                            )}
                                            aria-hidden="true"
                                        />
                                    ))}
                                </div>
                                <time className="text-sm text-muted-foreground" dateTime={review.createdAt}>
                                    {new Date(review.createdAt).toLocaleDateString('en-US', {
                                        year: 'numeric',
                                        month: 'long',
                                        day: 'numeric',
                                    })}
                                </time>
                            </div>
                        </div>
                    </div>

                    <p className="break-words text-base">{review.comment}</p>

                    <div className="flex items-center gap-2 sm:gap-4 flex-wrap" role="group" aria-label="Review actions">
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={handleLike}
                            disabled={likeReviewMutation.isPending}
                            className="gap-1 h-8 sm:h-9 px-2 sm:px-3 min-h-[44px]"
                            aria-label={`Like review, ${review.likes || 0} likes`}
                        >
                            <ThumbsUp className="h-3 w-3 sm:h-4 sm:w-4" aria-hidden="true" />
                            <span className="text-sm" aria-hidden="true">{review.likes || 0}</span>
                        </Button>

                        {/* View count is tracked automatically server-side on read, not by clicking — see reviewController's getAllApprovedReviews. */}
                        <div
                            className="flex items-center gap-1 h-8 sm:h-9 px-2 sm:px-3 text-muted-foreground"
                            aria-label={`View count: ${review.views || 0}`}
                        >
                            <Eye className="h-3 w-3 sm:h-4 sm:w-4" aria-hidden="true" />
                            <span className="text-sm" aria-hidden="true">{review.views || 0}</span>
                        </div>

                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowReplyForm(!showReplyForm)}
                            className="gap-1 h-8 sm:h-9 px-2 sm:px-3 min-h-[44px]"
                            aria-label={showReplyForm ? 'Cancel reply' : 'Reply to review'}
                            aria-expanded={showReplyForm}
                        >
                            <MessageCircle className="h-3 w-3 sm:h-4 sm:w-4" aria-hidden="true" />
                            <span className="text-sm">Reply</span>
                        </Button>
                    </div>

                    {/* Reply form */}
                    {showReplyForm && (
                        <ReplyForm
                            tourId={tourId}
                            reviewId={review.id}
                            onSuccess={() => {
                                setShowReplyForm(false);
                                onUpdate();
                            }}
                            onCancel={() => setShowReplyForm(false)}
                        />
                    )}

                    {/* Replies list */}
                    {review.replies && review.replies.length > 0 && (
                        <div className="mt-3 sm:mt-4 space-y-3 sm:space-y-4 pl-3 sm:pl-4 border-l-2" role="list" aria-label="Replies to this review">
                            {review.replies.map((reply) => (
                                <ReplyCard
                                    key={reply.id}
                                    reply={reply}
                                    tourId={tourId}
                                    reviewId={review.id}
                                    onUpdate={onUpdate}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </article>
    );
}

interface ReplyFormProps {
    tourId: string;
    reviewId: string;
    onSuccess: () => void;
    onCancel: () => void;
}

function ReplyForm({ tourId, reviewId, onSuccess, onCancel }: ReplyFormProps) {
    const [comment, setComment] = useState('');

    const addReplyMutation = useMutation({
        mutationFn: () => addReviewReply(tourId, reviewId, comment),
        onSuccess: () => {
            toast({
                title: 'Reply added',
                description: 'Your reply has been added successfully.',
                variant: 'default',
            });
            setComment('');
            onSuccess();
        },
        onError: (error) => {
            toast({
                title: 'Error',
                description: apiErrorMessage(error, 'Failed to add reply. Please try again.'),
                variant: 'destructive',
            });
        },
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!comment.trim()) {
            toast({
                title: 'Error',
                description: 'Please write a comment for your reply.',
                variant: 'destructive',
            });
            return;
        }
        addReplyMutation.mutate();
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-2 sm:space-y-3 mt-2 sm:mt-3">
            <Textarea
                placeholder="Write your reply..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                required
                className="text-sm"
            />
            <div className="flex gap-2 flex-wrap">
                <Button
                    type="submit"
                    size="sm"
                    disabled={addReplyMutation.isPending}
                    className="min-h-[44px] text-sm"
                >
                    <Send className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />
                    {addReplyMutation.isPending ? 'Sending...' : 'Send Reply'}
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onCancel}
                    className="min-h-[44px] text-sm"
                >
                    Cancel
                </Button>
            </div>
        </form>
    );
}

interface ReplyCardProps {
    reply: Reply;
    tourId: string;
    reviewId: string;
    onUpdate: () => void;
}

function ReplyCard({ reply, tourId, reviewId, onUpdate }: ReplyCardProps) {
    const likeReplyMutation = useMutation({
        mutationFn: () => likeReply(tourId, reviewId, reply.id),
        onSuccess: () => {
            onUpdate();
        },
        onError: (error) => {
            toast({ title: 'Like not saved', description: apiErrorMessage(error, 'Please try again.'), variant: 'destructive' });
        },
    });

    const incrementViewMutation = useMutation({
        mutationFn: () => incrementReplyView(tourId, reviewId, reply.id),
        onSuccess: () => {
            onUpdate();
        },
    });

    const handleLike = () => {
        likeReplyMutation.mutate();
    };

    const handleIncrementView = () => {
        incrementViewMutation.mutate();
    };

    const userName = reply.user?.name || 'Anonymous';
    const userAvatar = reply.user?.avatar ?? undefined;
    const initials = userName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return (
        <article className="flex gap-3" role="listitem">
            <Avatar className="h-8 w-8">
                {userAvatar && <AvatarImage src={userAvatar} alt={`${userName}'s avatar`} />}
                <AvatarFallback className="text-xs">{initials}</AvatarFallback>
            </Avatar>

            <div className="flex-1 space-y-2">
                <div>
                    <div className="flex items-center gap-2">
                        <h5 className="font-medium text-sm">{userName}</h5>
                        <time className="text-xs text-muted-foreground" dateTime={reply.createdAt}>
                            {new Date(reply.createdAt).toLocaleDateString('en-US', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                            })}
                        </time>
                    </div>
                </div>

                <p className="text-sm">{reply.comment}</p>

                <div className="flex items-center gap-3" role="group" aria-label="Reply actions">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleLike}
                        disabled={likeReplyMutation.isPending}
                        className="gap-1 h-7 px-2 min-h-[44px]"
                        aria-label={`Like reply, ${reply.likes || 0} likes`}
                    >
                        <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                        <span className="text-xs" aria-hidden="true">{reply.likes || 0}</span>
                    </Button>

                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleIncrementView}
                        disabled={incrementViewMutation.isPending}
                        className="gap-1 h-7 px-2 min-h-[44px]"
                        aria-label={`View count: ${reply.views || 0}`}
                    >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        <span className="text-xs" aria-hidden="true">{reply.views || 0}</span>
                    </Button>
                </div>
            </div>
        </article>
    );
}

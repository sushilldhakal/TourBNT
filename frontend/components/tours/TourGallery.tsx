'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { Images, Play } from 'lucide-react';
import { SectionHeading } from '@/components/common/SectionHeading';
import {
    Carousel,
    CarouselContent,
    CarouselItem,
    CarouselNext,
    CarouselPrevious,
    type CarouselApi,
} from '@/components/ui/carousel-lazy';
import { cn } from '@/lib/utils';
import { isVideo } from '@/lib/tourUtils';
import { GalleryItem, TourGalleryItem } from '@/types/types';
import { generateBlurDataURL, getImageSizes } from '@/lib/imageUtils';

interface TourGalleryProps {
    coverImage?: string | null;
    gallery?: GalleryItem[];
    title: string;
}

function VideoPlayer({ src, title }: { src: string; title?: string }) {
    return (
        <div className="relative w-full h-full bg-black">
            <video
                controls
                className="w-full h-full object-contain"
                preload="none"
                aria-label={title ? `Video: ${title}` : 'Tour video'}
            >
                <source src={src} type="video/mp4" />
                <source src={src} type="video/webm" />
                <source src={src} type="video/ogg" />
                <track kind="captions" />
                Your browser does not support the video tag.
            </video>
        </div>
    );
}

export function TourGallery({ coverImage, gallery = [], title }: TourGalleryProps) {
    const [currentSlide, setCurrentSlide] = useState(0);
    const [api, setApi] = useState<CarouselApi>();

    // Combine cover image with gallery items
    const allMedia: TourGalleryItem[] = [
        {
            image: coverImage ?? '',
            alt: title,
            type: isVideo(coverImage ?? '') ? 'video' as const : 'image' as const,
        },
        ...gallery.map((item): TourGalleryItem => {
            const imageUrl = item.image || item.url || item.secure_url || '';
            return {
                image: imageUrl,
                alt: item.alt || title,
                type: isVideo(imageUrl) ? 'video' as const : 'image' as const,
            };
        }),
    ].filter(item => item.image); // Filter out empty images

    // Update current slide when carousel changes
    useEffect(() => {
        if (!api) return;

        const onSelect = () => {
            setCurrentSlide(api.selectedScrollSnap());
        };

        api.on('select', onSelect);
        onSelect(); // Set initial value

        return () => {
            api.off('select', onSelect);
        };
    }, [api]);

    const handleThumbnailClick = (index: number) => {
        if (api) {
            api.scrollTo(index);
        }
    };

    if (allMedia.length === 0) {
        return null;
    }

    return (
        <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="gallery-heading">
            <div className="mb-4 flex items-center justify-between gap-3">
                <SectionHeading icon={Images} id="gallery-heading">Gallery</SectionHeading>
                {allMedia.length > 1 && <span className="text-sm text-muted-foreground">{currentSlide + 1} / {allMedia.length}</span>}
            </div>

            {/* Main Carousel */}
            <div className="relative mb-4" role="region" aria-label="Tour image gallery" aria-live="polite">
                <Carousel
                    setApi={setApi}
                    opts={{
                        align: 'start',
                        loop: true,
                    }}
                    className="w-full"
                >
                    <CarouselContent>
                        {allMedia.map((item, index) => (
                            <CarouselItem key={index} role="group" aria-label={`Slide ${index + 1} of ${allMedia.length}`}>
                                <div className="relative w-full aspect-video bg-muted rounded-xl overflow-hidden">
                                    {item.type === 'video' ? (
                                        <VideoPlayer src={item.image} title={item.alt} />
                                    ) : (
                                        <Image
                                            src={item.image}
                                            alt={item.alt}
                                            fill
                                            className="object-cover"
                                            sizes={getImageSizes('gallery')}
                                            priority={index === 0}
                                            loading={index === 0 ? 'eager' : 'lazy'}
                                            placeholder="blur"
                                            blurDataURL={generateBlurDataURL()}
                                        />
                                    )}
                                </div>
                            </CarouselItem>
                        ))}
                    </CarouselContent>
                    {allMedia.length > 1 && (
                        <>
                            <CarouselPrevious
                                className="left-1 sm:left-2 h-8 w-8 sm:h-10 sm:w-10"
                                aria-label="Previous image"
                            />
                            <CarouselNext
                                className="right-1 sm:right-2 h-8 w-8 sm:h-10 sm:w-10"
                                aria-label="Next image"
                            />
                        </>
                    )}
                </Carousel>
            </div>

            {/* Thumbnails in one row that scrolls sideways */}
            {allMedia.length > 1 && (
                <nav className="flex gap-2.5 overflow-x-auto p-1 [scrollbar-width:thin]" aria-label="Gallery thumbnail navigation">
                    {allMedia.map((item, index) => (
                        <button
                            key={index}
                            onClick={() => handleThumbnailClick(index)}
                            className={cn(
                                'relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg transition-all sm:w-32',
                                'hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2',
                                // Minimum touch target size for mobile (44x44px)
                                'min-h-[44px]',
                                currentSlide === index
                                    ? 'ring-2 ring-primary opacity-100'
                                    : 'opacity-60'
                            )}
                            aria-label={`View ${item.alt} - slide ${index + 1}`}
                            aria-current={currentSlide === index ? 'true' : 'false'}
                        >
                            <div className="relative w-full h-full bg-muted">
                                {item.type === 'video' ? (
                                    <>
                                        <video
                                            className="w-full h-full object-cover"
                                            preload="metadata"
                                            muted
                                        >
                                            <source src={item.image} type="video/mp4" />
                                        </video>
                                        {/* Play icon overlay */}
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                            <div className="bg-white/90 rounded-full p-1.5 sm:p-2" aria-hidden="true">
                                                <Play className="h-3 w-3 sm:h-4 sm:w-4 text-primary fill-primary" />
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <Image
                                        src={item.image}
                                        alt={item.alt}
                                        fill
                                        className="object-cover"
                                        sizes={getImageSizes('thumbnail')}
                                        loading="lazy"
                                        placeholder="blur"
                                        blurDataURL={generateBlurDataURL(200, 150)}
                                    />
                                )}
                            </div>
                        </button>
                    ))}
                </nav>
            )}
        </section>
    );
}

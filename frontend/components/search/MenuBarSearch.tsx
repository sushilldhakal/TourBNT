'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { ImageOff, Search, X } from 'lucide-react';
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ContentContainer } from '@/components/layout/PublicLayoutClient';
import { getApprovedCategories } from '@/lib/api/globalApi';
import { getLatestTours, getTourSearch } from '@/lib/api/tours';
import './MenuBarSearch.css';
import { Price } from '@/components/common/Price';
import { getTourPricing } from '@/lib/tourPricing';
import { cn } from '@/lib/utils';
import type { Tour, Category } from '@/types/types';

const DEBOUNCE_MS = 350;

const QUICK_LINKS = [
    { title: 'Find a Destination', href: '/destinations' },
    { title: 'Help Center', href: '/help' },
    { title: 'Travel Guides', href: '/blog' },
    { title: 'Contact Us', href: '/contact' },
];

interface MenuBarSearchProps {
    headerSearch: boolean;
    handleSearch: () => void;
}

export function MenuBarSearch({ handleSearch, headerSearch }: MenuBarSearchProps) {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [title, setTitle] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('');
    const [isHeaderFixed, setIsHeaderFixed] = useState(false);
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<Tour[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [latestTours, setLatestTours] = useState<Tour[]>([]);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Load suggestions only after the search panel opens. Fetching them on
    // every page mount duplicated the homepage's tour and category requests.
    useEffect(() => {
        if (!headerSearch) return;
        let cancelled = false;
        getApprovedCategories()
            .then((res: unknown) => {
                if (cancelled) return;
                const raw = res as { data?: Category[]; items?: Category[] } | Category[] | undefined;
                const list = Array.isArray(raw) ? raw : raw?.data ?? raw?.items ?? [];
                setCategories(Array.isArray(list) ? list : []);
            })
            .catch(() => {
                if (!cancelled) setCategories([]);
            });
        getLatestTours()
            .then((res: unknown) => {
                if (cancelled) return;
                const raw = res as { data?: Tour[] } | Tour[] | undefined;
                const list = Array.isArray(raw) ? raw : raw?.data ?? [];
                setLatestTours(Array.isArray(list) ? list : []);
            })
            .catch(() => {
                if (!cancelled) setLatestTours([]);
            });
        return () => { cancelled = true; };
    }, [headerSearch]);

    useEffect(() => {
        const checkHeaderFixed = () => {
            const header = document.getElementById('main-header');
            if (header) {
                setIsHeaderFixed(header.classList.contains('fixed'));
            }
        };

        window.addEventListener('scroll', checkHeaderFixed);
        checkHeaderFixed();

        return () => {
            window.removeEventListener('scroll', checkHeaderFixed);
        };
    }, []);

    const runSearch = useCallback(async (keyword: string, categoryId: string) => {
        setIsSearching(true);
        try {
            const categoryName = categoryId && categories.length
                ? (categories.find((c) => (c as { _id?: string })._id === categoryId || (c as { id?: string }).id === categoryId) as { name?: string } | undefined)?.name
                : undefined;
            const { items } = await getTourSearch({
                keyword: keyword.trim() || undefined,
                category: categoryName,
                page: 1,
                limit: 12,
            });
            setSearchResults(Array.isArray(items) ? (items as Tour[]) : []);
        } catch {
            setSearchResults([]);
        } finally {
            setIsSearching(false);
        }
    }, [categories]);

    const closeSearch = useCallback(() => {
        setTitle('');
        setSelectedCategory('');
        setSearchResults([]);
        handleSearch();
    }, [handleSearch]);

    // Put the cursor in the box when the search opens, and let Escape close it.
    useEffect(() => {
        if (!headerSearch) return;
        const focusTimer = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 100);
        const onKeyDown = (event: KeyboardEvent) => {
            // An open category list uses Escape to close itself first.
            if (event.key === 'Escape' && !event.defaultPrevented) closeSearch();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => {
            clearTimeout(focusTimer);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [headerSearch, closeSearch]);

    const hasFilter = !!(title.trim() || selectedCategory);

    // Debounced search when title or category changes
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (!hasFilter) return;
        debounceRef.current = setTimeout(() => {
            debounceRef.current = null;
            runSearch(title, selectedCategory);
        }, DEBOUNCE_MS);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [title, selectedCategory, hasFilter, runSearch]);

    const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setTitle(e.target.value);
    };

    const handleCategorySelect = (category: string) => {
        setSelectedCategory(category === 'all' ? '' : category);
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
        }
        await runSearch(title, selectedCategory);
    };

    // With no filter, show the latest tours rather than the last search's results.
    const displayTours = hasFilter ? searchResults : latestTours;

    return (
        <>
            <button
                type="button"
                tabIndex={-1}
                aria-label="Close search"
                onClick={closeSearch}
                className={cn('cd-search-veil fixed inset-0 z-[55] cursor-default bg-slate-950/60', headerSearch && 'is-open')}
            />
            <div
                id="search"
                role="search"
                aria-hidden={!headerSearch}
                className={cn('cd-main-search fixed inset-x-0 top-0 z-[60] w-full bg-secondary shadow-md', headerSearch && 'is-open')}
            >
                <form
                    onSubmit={handleSubmit}
                    className={cn('relative z-10 bg-secondary px-4 transition-[height] duration-300', isHeaderFixed ? 'h-[66px]' : 'h-[106px]')}
                >
                    <ContentContainer className="flex h-full items-center gap-3">
                        <input
                            ref={inputRef}
                            className="h-12 min-w-0 flex-1 rounded-md bg-transparent px-3 text-lg text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-xl"
                            type="search"
                            value={title}
                            onChange={handleTitleChange}
                            placeholder="Search tours by name"
                            aria-label="Search tours by name"
                        />
                        <div className="hidden items-center gap-3 md:flex">
                            <span>in</span>
                            <Select value={selectedCategory || 'all'} onValueChange={handleCategorySelect}>
                                <SelectTrigger className="w-[200px] bg-card" aria-label="Category">
                                    <SelectValue placeholder="All categories" />
                                </SelectTrigger>
                                <SelectContent className="z-[70]">
                                    <SelectGroup>
                                        <SelectItem value="all">All categories</SelectItem>
                                        {categories.map((category) => {
                                            const catId = (category as { _id?: string })._id ?? (category as { id?: string }).id ?? '';
                                            return <SelectItem key={catId} value={catId}>{category.name}</SelectItem>;
                                        })}
                                    </SelectGroup>
                                </SelectContent>
                            </Select>
                        </div>
                        <button
                            type="submit"
                            aria-label="Search"
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
                        >
                            <Search className="h-5 w-5" />
                        </button>
                        <button
                            type="button"
                            aria-label="Close search"
                            className="flex h-11 w-11 shrink-0 items-center justify-center"
                            onClick={closeSearch}
                        >
                            <X />
                        </button>
                    </ContentContainer>
                </form>

                <ContentContainer className="cd-search-suggestions absolute inset-x-0 top-full flex max-h-[calc(100dvh-120px)] gap-10 overflow-y-auto rounded-b-xl bg-secondary px-6 pb-6 pt-4 shadow-2xl">
                    <div className="min-w-0 flex-1">
                        <p className="mb-3 border-b pb-2 font-semibold" aria-live="polite">
                            {!hasFilter
                                ? 'Tours'
                                : isSearching
                                    ? 'Searching…'
                                    : `${displayTours.length} ${displayTours.length === 1 ? 'tour' : 'tours'} found`}
                        </p>
                        {isSearching && displayTours.length === 0 ? (
                            <div className="flex items-center space-x-4">
                                <Skeleton className="h-15 w-22 rounded-md" />
                                <div className="space-y-2">
                                    <Skeleton className="h-4 w-[200px]" />
                                    <Skeleton className="h-4 w-[140px]" />
                                </div>
                            </div>
                        ) : (
                            <ul className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                                {displayTours.map((tour) => {
                                    const tourId = (tour as { _id?: string })._id ?? (tour as { id?: string }).id ?? '';
                                    const { displayPrice } = getTourPricing(tour);
                                    return (
                                        <li key={tourId}>
                                            <Link
                                                href={`/tours/${tourId}`}
                                                onClick={closeSearch}
                                                className="flex items-center gap-4 rounded-lg p-1.5 hover:bg-card"
                                            >
                                                <span className="flex h-15 w-22 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                                                    {tour.coverImage ? (
                                                        <Image
                                                            className="h-full w-full object-cover"
                                                            src={tour.coverImage}
                                                            alt=""
                                                            width={176}
                                                            height={120}
                                                        />
                                                    ) : (
                                                        <ImageOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                                    )}
                                                </span>
                                                <span className="min-w-0 leading-snug">
                                                    <span className="line-clamp-2 font-medium">{tour.title}</span>
                                                    {displayPrice > 0 && (
                                                        <span className="text-sm text-muted-foreground">From <Price usd={displayPrice} /></span>
                                                    )}
                                                </span>
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    <nav aria-label="Quick links" className="hidden w-44 shrink-0 flex-col md:flex">
                        <p className="mb-1 border-b pb-2 font-semibold">Quick Links</p>
                        {QUICK_LINKS.map((link) => (
                            <Link key={link.href} href={link.href} onClick={closeSearch} className="py-1.5 hover:text-primary">{link.title}</Link>
                        ))}
                    </nav>
                </ContentContainer>
            </div>
        </>
    );
}

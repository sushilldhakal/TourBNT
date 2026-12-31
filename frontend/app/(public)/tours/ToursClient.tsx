'use client';

import { PageBanner, PageBody } from '@/components/layout/PageBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import TourFilters from '@/components/tours/TourFilters';
import TourCard, { TourCardSkeleton } from '@/components/tours/TourCard';
import { TripSearch } from '@/components/mobile/TripSearch';
import { lengthOf, TRIP_LENGTHS, whoLabel } from '@/lib/tripSearch';
import TourSearch from '@/components/tours/TourSearch';
import { useToursInfinite, useApprovedCategories, useApprovedDestinations } from '@/lib/queries';
import { RelevantAdSlot } from '@/components/ads/RelevantAdSlot';
import { useUserLocation } from '@/lib/hooks/useUserLocation';
import { useRef, useCallback, useEffect, useState, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, MapPin, SearchX, SlidersHorizontal, TriangleAlert } from 'lucide-react';
import type { Category, Destination, Tour } from '@/types/types';
import { listFrom } from '@/lib/api/apiClient';
import type { TourListFilters } from '@/lib/api/tours';
import { buildTourSearchUrl, PRICE_MAX, PRICE_MIN } from '@/lib/tourSearchUrl';
import { getPriceBands, priceLabel } from '@/lib/priceBands';
import { getTourPricing } from '@/lib/tourPricing';
import { formatDay } from '@/lib/tourDisplay';
import { cn } from '@/lib/utils';
import { parseISO } from 'date-fns';

type UrlFilters = { destination: string; category: string; keyword: string; priceRange: string; startDate: string; endDate: string; minDays: number; maxDays: number; guests: number };

/** A whole number from the address, or 0 when it isn't there. */
const count = (v: string | null) => (v && /^\d{1,3}$/.test(v) ? Number(v) : 0);

const isDay = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');

/**
 * Applies ?destination= / ?type= / ?keyword= (what the search form and destination links
 * produce) to the page's filters, including when the search form updates the URL in place.
 * Rendered inside its own Suspense boundary so only this null-rendering component — not the
 * whole server-rendered tour grid — waits for the URL on first load.
 */
function UrlFilterSync({ onChange }: { onChange: (filters: UrlFilters) => void }) {
    const params = useSearchParams();
    const destination = params.get('destination') || 'all';
    const category = params.get('type') || params.get('category') || 'all';
    const keyword = params.get('keyword') || '';
    const min = params.get('minPrice');
    const max = params.get('maxPrice');
    // Same "min-max" form the price dropdown uses; the full default range means no price filter.
    const priceRange = (min || max) && !(Number(min ?? PRICE_MIN) <= PRICE_MIN && Number(max ?? PRICE_MAX) >= PRICE_MAX)
        ? `${Number(min ?? PRICE_MIN)}-${Number(max ?? PRICE_MAX)}` : 'all';
    const startDate = isDay(params.get('startDate'));
    const endDate = isDay(params.get('endDate'));
    const minDays = count(params.get('minDays'));
    const maxDays = count(params.get('maxDays'));
    const guests = count(params.get('guests'));
    useEffect(() => {
        onChange({ destination, category, keyword, priceRange, startDate, endDate, minDays, maxDays, guests });
    }, [destination, category, keyword, priceRange, startDate, endDate, minDays, maxDays, guests, onChange]);
    return null;
}

export function ToursClient() {
    // Filter state management
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [selectedDestination, setSelectedDestination] = useState<string>('all');
    const [priceRange, setPriceRange] = useState<string>('all');
    const [sortOption, setSortOption] = useState<string>('featured');
    const [keyword, setKeyword] = useState('');
    // Travel dates from the search form (YYYY-MM-DD).
    const [dates, setDates] = useState<{ start: string; end: string }>({ start: '', end: '' });
    // Trip length and travellers, from the phone search. 0 means not asked.
    const [party, setParty] = useState({ minDays: 0, maxDays: 0, guests: 0 });
    // What the last search link asked for, so the search form opens showing it.
    const [searched, setSearched] = useState<UrlFilters | null>(null);
    // On a phone the search form is folded away, so tours are the first thing on the page.
    const [searchOpen, setSearchOpen] = useState(false);
    const router = useRouter();
    const { coords: userCoords, status: locationStatus, request: requestLocation } = useUserLocation();

    const applyUrlFilters = useCallback((filters: UrlFilters) => {
        const { destination, category, keyword: kw, priceRange: pr, startDate, endDate, minDays, maxDays, guests } = filters;
        setSearched(filters);
        setSearchOpen(false);
        setSelectedDestination(destination);
        setSelectedCategory(category);
        setKeyword(kw);
        setPriceRange(pr);
        setDates({ start: startDate, end: endDate });
        setParty({ minDays, maxDays, guests });
    }, []);

    // A filter changed on the page goes in the URL too, so Back from a tour returns to the same list.
    const changeFilters = (change: Partial<UrlFilters>) => {
        const next: UrlFilters = {
            destination: selectedDestination, category: selectedCategory, keyword, priceRange, startDate: dates.start, endDate: dates.end, ...party, ...change,
        };
        applyUrlFilters(next);
        const [min, max] = next.priceRange === 'all' ? [PRICE_MIN, PRICE_MAX] : next.priceRange.split('-').map(Number);
        window.history.replaceState(null, '', buildTourSearchUrl({
            keyword: next.keyword,
            destinationId: next.destination === 'all' ? undefined : next.destination,
            categoryId: next.category === 'all' ? undefined : next.category,
            from: next.startDate ? parseISO(next.startDate) : undefined,
            to: next.endDate ? parseISO(next.endDate) : undefined,
            priceRange: [min, max],
            minDays: next.minDays,
            maxDays: next.maxDays,
            guests: next.guests,
        }));
    };

    // View mode state
    const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

    // Intersection observer ref for infinite scroll
    const observerRef = useRef<HTMLDivElement>(null);

    // Every filter is applied by the server, across all tours, so infinite scroll pages through the real
    // results (filtering in the browser only ever saw the tours loaded so far).
    const serverFilters = useMemo<TourListFilters | undefined>(() => {
        const [min, max] = priceRange !== 'all' ? priceRange.split('-').map((n) => Number(n)) : [NaN, NaN];
        const f: TourListFilters = {
            destination: selectedDestination !== 'all' ? selectedDestination : undefined,
            category: selectedCategory !== 'all' ? selectedCategory : undefined,
            keyword: keyword.trim() || undefined,
            minPrice: Number.isFinite(min) ? min : undefined,
            maxPrice: Number.isFinite(max) ? max : undefined,
            startDate: dates.start || undefined,
            endDate: dates.end || undefined,
            minDays: party.minDays || undefined,
            maxDays: party.maxDays || undefined,
            guests: party.guests || undefined,
        };
        return Object.values(f).some((v) => v !== undefined) ? f : undefined;
    }, [selectedDestination, selectedCategory, keyword, priceRange, dates, party]);

    const {
        data: toursData,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isLoading: isLoadingTours,
        isError: isErrorTours,
        refetch,
    } = useToursInfinite(12, serverFilters);
    // The unfiltered list (already loaded with the page) keeps the price choices steady while filters change.
    const { data: baseData } = useToursInfinite(12);

    const { data: categoriesData } = useApprovedCategories();
    const { data: destinationsData } = useApprovedDestinations();
    const categories = listFrom<Category>(categoriesData, 'data', 'items');
    const destinations = listFrom<Destination>(destinationsData, 'data', 'items');

    // Intersection observer callback for infinite scroll
    const handleObserver = useCallback(
        (entries: IntersectionObserverEntry[]) => {
            const [target] = entries;
            if (target.isIntersecting && hasNextPage && !isFetchingNextPage) {
                fetchNextPage();
            }
        },
        [fetchNextPage, hasNextPage, isFetchingNextPage]
    );

    // Set up intersection observer
    useEffect(() => {
        const element = observerRef.current;
        if (!element) return;

        const observer = new IntersectionObserver(handleObserver, {
            threshold: 0.1,
        });

        observer.observe(element);

        return () => {
            if (element) {
                observer.unobserve(element);
            }
        };
    }, [handleObserver]);

    // Flatten all pages of tours
    const allTours = useMemo(() => toursData?.pages.flatMap((page) => page?.data ?? []) ?? [], [toursData]);


    // Price choices come from the whole catalogue; a range typed into the search form is added so it shows as chosen.
    const priceRanges = useMemo(() => {
        const bands = getPriceBands(baseData?.pages.flatMap((page) => page?.data ?? []).map((tour) => tour.price) ?? []);
        if (priceRange === 'all' || bands.some((band) => band.value === priceRange)) return bands;
        const [min, max] = priceRange.split('-').map(Number);
        return [...bands, { value: priceRange, label: priceLabel(min, max) }];
    }, [baseData, priceRange]);

    // Sorting happens here, so bring in the remaining pages first (up to about 100 tours).
    const loadedPages = toursData?.pages.length ?? 0;
    useEffect(() => {
        if (sortOption !== 'featured' && hasNextPage && !isFetchingNextPage && loadedPages < 8) fetchNextPage();
    }, [sortOption, hasNextPage, isFetchingNextPage, loadedPages, fetchNextPage]);

    // What the ad strip is "about". An explicit filter or search wins. With nothing chosen it is where the
    // visitor is (if they allowed location) and the places / tour types of the first tours shown — the
    // server uses the location when a destination is really nearby and the on-screen guess otherwise.
    const adContext = useMemo(() => {
        if (selectedDestination !== 'all' || selectedCategory !== 'all') {
            return {
                destinationIds: selectedDestination !== 'all' ? [selectedDestination] : undefined,
                categoryIds: selectedCategory !== 'all' ? [selectedCategory] : undefined,
                near: undefined,
            };
        }
        if (keyword.trim()) return { destinationIds: undefined, categoryIds: undefined, near: undefined };
        const dests = new Set<string>();
        const cats = new Set<string>();
        for (const t of allTours.slice(0, 12)) {
            const d = t.destinationId ?? (typeof t.destination === 'string' ? t.destination : t.destination?.id);
            if (d) dests.add(d);
            for (const c of t.category ?? []) {
                if (c.id) cats.add(c.id);
            }
        }
        return { destinationIds: dests.size ? [...dests] : undefined, categoryIds: cats.size ? [...cats] : undefined, near: userCoords ?? undefined };
    }, [allTours, selectedDestination, selectedCategory, keyword, userCoords]);
    const nothingChosen = selectedDestination === 'all' && selectedCategory === 'all' && !keyword.trim();

    // Client-side filtering logic
    const filteredTours = useMemo(() => {
        const filtered = [...allTours] as Tour[];

        // Category, destination, keyword, price and dates are already applied by the server (serverFilters).

        // Sort tours
        switch (sortOption) {
            case 'name':
                filtered.sort((a, b) => a.title.localeCompare(b.title));
                break;
            case 'price-low':
                filtered.sort((a, b) => getTourPricing(a).displayPrice - getTourPricing(b).displayPrice);
                break;
            case 'price-high':
                filtered.sort((a, b) => getTourPricing(b).displayPrice - getTourPricing(a).displayPrice);
                break;
            case 'date-new':
                filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                break;
            case 'rating':
                filtered.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
                break;
            case 'featured':
            default:
                // Keep original order for featured
                break;
        }

        return filtered;
    }, [allTours, sortOption]);


    // Reset filters function
    const handleResetFilters = useCallback(() => {
        setSelectedCategory('all');
        setSelectedDestination('all');
        setKeyword('');
        setPriceRange('all');
        setSortOption('featured');
        setDates({ start: '', end: '' });
        setParty({ minDays: 0, maxDays: 0, guests: 0 });
        // Drop the search from the URL too, so a reload doesn't bring it back.
        router.replace('/tours', { scroll: false });
    }, [router]);


    const totalTours = Math.max(toursData?.pages[0]?.totalTours ?? 0, filteredTours.length);
    const dateLabel = dates.start && dates.end
        ? `${formatDay(dates.start)} – ${formatDay(dates.end)}`
        : dates.start ? `From ${formatDay(dates.start)}` : dates.end ? `Until ${formatDay(dates.end)}` : '';
    const tripLength = lengthOf(party.minDays || undefined, party.maxDays || undefined);
    const lengthLabel = !party.minDays && !party.maxDays ? '' : tripLength === 'any' ? 'Trip length' : TRIP_LENGTHS.find((l) => l.value === tripLength)!.label;
    const gridClass = 'grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3';

    return (
        <>
            <Suspense fallback={null}>
                <UrlFilterSync onChange={applyUrlFilters} />
            </Suspense>

            {/* Skip to main content link for keyboard users */}
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:absolute focus:top-0 focus:left-0 focus:z-50 focus:p-4 focus:bg-primary focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-primary-foreground"
            >
                Skip to main content
            </a>

            {/* After a search on a phone, the results come first. */}
            <div className={cn(serverFilters && 'max-md:hidden')}>
                <PageBanner title="Explore Our Tours" subtitle="Treks, safaris, culture and family trips, run by local operators" crumbs={[{ label: 'Tours' }]} />
            </div>

            <PageBody className="py-6 md:py-10">
                <div id="main-content" className="flex flex-col gap-6 lg:flex-row lg:gap-8">
                    <div className="md:hidden">
                        <TripSearch
                            trip={{
                                destinationId: selectedDestination === 'all' ? '' : selectedDestination,
                                keyword,
                                startDate: dates.start,
                                endDate: dates.end,
                                length: tripLength,
                                adults: party.guests,
                                children: 0,
                            }}
                            keep={{
                                categoryId: selectedCategory === 'all' ? undefined : selectedCategory,
                                priceRange: priceRange === 'all' ? undefined : (priceRange.split('-').map(Number) as [number, number]),
                            }}
                        />
                    </div>
                    <aside className="hidden w-full md:block lg:order-last lg:w-72 lg:shrink-0 xl:w-80">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-12 w-full justify-start rounded-xl text-base lg:hidden"
                            aria-expanded={searchOpen}
                            aria-controls="tour-search-panel"
                            onClick={() => setSearchOpen((open) => !open)}
                        >
                            <SlidersHorizontal className="mr-2 h-5 w-5 text-primary" aria-hidden="true" />
                            {searchOpen ? 'Hide search' : 'Search by name, dates or price'}
                        </Button>
                        <div
                            id="tour-search-panel"
                            className={cn('rounded-xl border bg-card p-5 max-lg:mt-3 lg:sticky lg:top-24', !searchOpen && 'max-lg:hidden')}
                        >
                            <h2 className="mb-4 text-lg font-semibold">Search Tours</h2>
                            <TourSearch key={JSON.stringify(searched)} initial={searched} />
                        </div>
                    </aside>

                    <div className="min-w-0 flex-1 space-y-5">
                        <section aria-label="Tour filters">
                            <TourFilters
                                selectedCategory={selectedCategory}
                                selectedDestination={selectedDestination}
                                priceRange={priceRange}
                                keyword={keyword}
                                dates={dateLabel}
                                viewMode={viewMode}
                                sort={sortOption}
                                resultCount={isLoadingTours || isErrorTours ? null : totalTours}
                                categories={categories}
                                destinations={destinations}
                                priceRanges={priceRanges}
                                onCategoryChange={(category) => changeFilters({ category })}
                                onDestinationChange={(destination) => changeFilters({ destination })}
                                onPriceRangeChange={(range) => changeFilters({ priceRange: range })}
                                onKeywordClear={() => changeFilters({ keyword: '' })}
                                length={lengthLabel}
                                guests={whoLabel(party.guests)}
                                onLengthClear={() => changeFilters({ minDays: 0, maxDays: 0 })}
                                onGuestsClear={() => changeFilters({ guests: 0 })}
                                onDatesClear={() => changeFilters({ startDate: '', endDate: '' })}
                                onViewModeChange={setViewMode}
                                onSortChange={setSortOption}
                                onReset={handleResetFilters}
                            />
                        </section>

                        {/* Businesses connected to what the visitor is looking at: the chosen
                            destination / tour type / search words or, when nothing is chosen, the places
                            and tour types of the tours on screen. Never generic filler. */}
                        {nothingChosen && locationStatus === 'prompt' && (
                            <button
                                type="button"
                                onClick={requestLocation}
                                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
                            >
                                <MapPin className="h-4 w-4" aria-hidden="true" />Show businesses near me
                            </button>
                        )}
                        {/* Wait for the location check so the strip doesn't show one set of ads and then swap. */}
                        {locationStatus !== 'checking' && locationStatus !== 'loading' && (
                            <RelevantAdSlot
                                placementSlot="search_results"
                                layout="row"
                                limit={3}
                                destinationIds={adContext.destinationIds}
                                categoryIds={adContext.categoryIds}
                                near={adContext.near}
                                q={keyword || undefined}
                                title="Sponsored · local businesses"
                            />
                        )}

                        {isLoadingTours && (
                            <div className={gridClass}>
                                {Array.from({ length: 6 }, (_, i) => <TourCardSkeleton key={i} />)}
                            </div>
                        )}

                        {isErrorTours && !isLoadingTours && (
                            <EmptyState icon={TriangleAlert} title="We couldn't load the tours" text="Please check your connection and try again.">
                                <Button onClick={() => refetch()}>Try again</Button>
                            </EmptyState>
                        )}

                        {!isLoadingTours && !isErrorTours && (
                            <>
                                {filteredTours.length === 0 && (
                                    serverFilters ? (
                                        <EmptyState icon={SearchX} title="No tours match your search" text="Try fewer filters, a wider price range or different dates.">
                                            <Button onClick={handleResetFilters}>Clear all filters</Button>
                                        </EmptyState>
                                    ) : (
                                        <EmptyState icon={SearchX} title="No tours available at the moment" text="Please check back soon for new tours." />
                                    )
                                )}

                                {filteredTours.length > 0 && (
                                    <div className={viewMode === 'grid' ? gridClass : 'grid grid-cols-1 gap-5'}>
                                        {filteredTours.map((tour, index) => (
                                            <TourCard key={tour.id ?? `tour-${index}`} tour={tour} viewMode={viewMode} />
                                        ))}
                                    </div>
                                )}

                                {/* Reaching this loads the next page of tours. */}
                                <div ref={observerRef} className="flex min-h-10 items-center justify-center py-2 text-sm text-muted-foreground">
                                    {isFetchingNextPage && <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />Loading more tours…</>}
                                    {!hasNextPage && filteredTours.length > 3 && `That's all ${totalTours} tours`}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </PageBody>
        </>
    );
}

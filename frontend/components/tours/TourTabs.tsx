'use client';

import { getTourPricing } from '@/lib/tourPricing';
import type { Departure, RichText, Tour } from '@/types/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import RichTextRenderer from '@/components/RichTextRenderer';
import { ItineraryAccordion } from './ItineraryAccordion';
import { BasePricing } from './BasePricing';
import { PricingOptions } from './PricingOptions';
import { DepartureManager } from './DepartureManager';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from '@/components/ui/accordion';
import { CalendarDays, CheckCircle2, CircleHelp, FileText, Route, XCircle } from 'lucide-react';
import { SectionHeading } from '@/components/common/SectionHeading';
import { calendarDay } from '@/lib/calendarDay';
import { requestBookDate } from '@/lib/bookDateEvent';

interface TourTabsProps {
    tour: Tour;
    onBookNow?: (departure: Departure) => void;
    /** Destination list from relatedData for resolving itinerary destination IDs to names */
    destinations?: { id: string; name: string }[];
}

export function TourTabs({ tour, onBookNow, destinations }: TourTabsProps) {
    // The same numbers as the tour card and the booking form, so the page never quotes two prices.
    const { originalPrice, displayPrice, hasDiscount } = getTourPricing(tour);
    return (
        <Tabs defaultValue="description" className="w-full">
            <TabsList className="w-full grid grid-cols-4 h-auto gap-1 rounded-xl border bg-secondary p-1.5" role="tablist" aria-label="Tour information tabs">
                <TabsTrigger
                    value="description"
                    className="min-h-11 rounded-lg px-2 text-sm font-semibold sm:text-base data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    role="tab"
                >
                    <span className="hidden sm:inline">Description</span>
                    <span className="sm:hidden">Info</span>
                </TabsTrigger>
                <TabsTrigger
                    value="itinerary"
                    className="min-h-11 rounded-lg px-2 text-sm font-semibold sm:text-base data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    role="tab"
                >
                    <span className="hidden sm:inline">Itinerary & Direction</span>
                    <span className="sm:hidden">Itinerary</span>
                </TabsTrigger>
                <TabsTrigger
                    value="pricing"
                    className="min-h-11 rounded-lg px-2 text-sm font-semibold sm:text-base data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    role="tab"
                >
                    <span className="hidden sm:inline">Price & Dates</span>
                    <span className="sm:hidden">Pricing</span>
                </TabsTrigger>
                <TabsTrigger
                    value="faqs"
                    className="min-h-11 rounded-lg px-2 text-sm font-semibold sm:text-base data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    role="tab"
                >
                    FAQs
                </TabsTrigger>
            </TabsList>

            {/* Description Tab */}
            <TabsContent value="description" className="space-y-4 sm:space-y-6 mt-4 sm:mt-6" role="tabpanel">
                {/* Tour Description */}
                {tour.description && (
                    <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="about-heading">
                        <SectionHeading as="h3" icon={FileText} id="about-heading" className="mb-4">About This Tour</SectionHeading>
                        <RichTextRenderer content={tour.description} />
                    </section>
                )}

                {/* Inclusions and Exclusions */}
                <InclusionsExclusions
                    inclusions={tour.include}
                    exclusions={tour.exclude}
                />
            </TabsContent>

            {/* Itinerary Tab */}
            <TabsContent value="itinerary" className="space-y-4 sm:space-y-6 mt-4 sm:mt-6" role="tabpanel">
                <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="itinerary-heading">
                    <SectionHeading as="h3" icon={Route} id="itinerary-heading" className="mb-5">Tour Itinerary</SectionHeading>

                    {tour.itinerary && tour.itinerary.length > 0 ? (
                        <ItineraryAccordion
                            itinerary={tour.itinerary}
                            outline={tour.outline ?? undefined}
                            destinations={destinations}
                        />
                    ) : (
                        <div className="text-center py-8 text-muted-foreground text-sm sm:text-base" role="status">
                            No itinerary information available
                        </div>
                    )}
                </section>
            </TabsContent>

            {/* Pricing Tab */}
            <TabsContent value="pricing" className="space-y-4 sm:space-y-6 mt-4 sm:mt-6" role="tabpanel">
                {/* Base Pricing */}
                <BasePricing
                    basePrice={originalPrice}
                    saleEnabled={hasDiscount}
                    salePrice={displayPrice}
                    pricePerPerson={tour.pricePerPerson}
                    priceLockDate={tour.priceLockDate ?? undefined}
                />

                {/* Advanced Pricing Options */}
                {tour.pricingOptionsEnabled && tour.pricingOptions && tour.pricingOptions.length > 0 && (
                    <PricingOptions pricingOptions={tour.pricingOptions} />
                )}

                {/* Departure Dates */}
                {tour.tourDates && (
                    <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="departures-heading">
                        <SectionHeading as="h3" icon={CalendarDays} id="departures-heading" className="mb-5">Available Departure Dates</SectionHeading>
                        <DepartureManager
                            tourDates={tour.tourDates}
                            basePrice={originalPrice}
                            salePrice={displayPrice}
                            saleEnabled={hasDiscount}
                            pricingOptions={tour.pricingOptionsEnabled ? tour.pricingOptions : undefined}
                            pricePerPerson={tour.pricePerPerson}
                            onBookNow={(departure) => {
                                const day = calendarDay(departure.dateRange.from);
                                if (day) requestBookDate(day);
                                onBookNow?.(departure);
                            }}
                        />
                    </section>
                )}
            </TabsContent>

            {/* FAQs Tab */}
            <TabsContent value="faqs" className="space-y-4 sm:space-y-6 mt-4 sm:mt-6" role="tabpanel">
                <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="faqs-heading">
                    <SectionHeading as="h3" icon={CircleHelp} id="faqs-heading" className="mb-3">Frequently Asked Questions</SectionHeading>

                    {tour.faqs && tour.faqs.length > 0 ? (
                        <Accordion type="single" collapsible className="w-full">
                            {tour.faqs.map((faq, index) => (
                                <AccordionItem key={faq.id || faq.faqId || index} value={`faq-${index}`}>
                                    <AccordionTrigger
                                        className="text-left text-base font-semibold"
                                        aria-label={`Question: ${faq.question}`}
                                    >
                                        {faq.question}
                                    </AccordionTrigger>
                                    <AccordionContent className="text-base">
                                        <RichTextRenderer content={faq.answer} />
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    ) : (
                        <div className="text-center py-8 text-muted-foreground text-sm sm:text-base" role="status">
                            No FAQs available for this tour
                        </div>
                    )}
                </section>
            </TabsContent>
        </Tabs>
    );
}

interface InclusionsExclusionsProps {
    inclusions?: RichText;
    exclusions?: RichText;
}

/** Rich text (string) or a list; an empty list (the database default) means nothing to show. */
const hasContent = (v?: RichText) => (Array.isArray(v) ? v.length > 0 : !!v);

function InclusionsExclusions({ inclusions: rawInclusions, exclusions: rawExclusions }: InclusionsExclusionsProps) {
    const inclusions = hasContent(rawInclusions) ? rawInclusions : undefined;
    const exclusions = hasContent(rawExclusions) ? rawExclusions : undefined;
    if (!inclusions && !exclusions) {
        return null;
    }

    return (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            {/* Inclusions */}
            {inclusions && (
                <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="inclusions-heading">
                    <div className="flex items-center gap-2 mb-3 sm:mb-4">
                        <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5 text-green-600 dark:text-green-400 shrink-0" aria-hidden="true" />
                        <h3 id="inclusions-heading" className="text-lg font-bold">What&apos;s Included</h3>
                    </div>
                    <div className="[&_li]:relative [&_li]:pl-6 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:font-bold [&_li]:before:text-green-600 [&_li]:before:content-['✓'] [&_ul]:list-none [&_ul]:space-y-2 [&_ul]:pl-0">
                        <RichTextRenderer content={inclusions} />
                    </div>
                </section>
            )}

            {/* Exclusions */}
            {exclusions && (
                <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="exclusions-heading">
                    <div className="flex items-center gap-2 mb-3 sm:mb-4">
                        <XCircle className="h-4 w-4 sm:h-5 sm:w-5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                        <h3 id="exclusions-heading" className="text-lg font-bold">What&apos;s Not Included</h3>
                    </div>
                    <div className="[&_li]:relative [&_li]:pl-6 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:font-bold [&_li]:before:text-red-600 [&_li]:before:content-['✕'] [&_ul]:list-none [&_ul]:space-y-2 [&_ul]:pl-0">
                        <RichTextRenderer content={exclusions} />
                    </div>
                </section>
            )}
        </div>
    );
}

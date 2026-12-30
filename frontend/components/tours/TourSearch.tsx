"use client";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar-lazy";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { DualRangeSlider } from "@/components/ui/dual-range-slider";
import { format, parseISO } from "date-fns";
import { CalendarIcon, Search as SearchIcon } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "@/components/ui/calendar-lazy";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/use-toast";
import { useApprovedCategories, useApprovedDestinations } from "@/lib/queries";
import { listFrom } from "@/lib/api/apiClient";
import { buildTourSearchUrl, PRICE_MAX, PRICE_MIN } from "@/lib/tourSearchUrl";

const ALL_FILTER_VALUE = "__all__";

interface TourSearchProps {
    /** The search the page is already showing; `all` and empty strings mean not set. */
    initial?: { destination: string; category: string; keyword: string; priceRange: string; startDate: string; endDate: string } | null;
}

const TourSearch = ({ initial }: TourSearchProps) => {
    const chosen = (value?: string) => (value && value !== "all" ? value : ALL_FILTER_VALUE);
    const router = useRouter();
    const { toast } = useToast();
    const { data: categoriesData } = useApprovedCategories();
    const { data: destinationsData } = useApprovedDestinations();

    const categories = listFrom<{ _id?: string; id?: string; name?: string }>(categoriesData, 'data', 'items');
    const destinations = listFrom<{ _id?: string; id?: string; name?: string }>(destinationsData, 'data', 'items');

    const [keyword, setKeyword] = useState(initial?.keyword ?? "");
    const [destination, setDestination] = useState(chosen(initial?.destination));
    const [tourType, setTourType] = useState(chosen(initial?.category));
    const [date, setDate] = useState<DateRange | undefined>({
        from: initial?.startDate ? parseISO(initial.startDate) : undefined,
        to: initial?.endDate ? parseISO(initial.endDate) : undefined,
    });
    const [priceRange, setPriceRange] = useState<[number, number]>(() => {
        const [min, max] = initial && initial.priceRange !== "all" ? initial.priceRange.split("-").map(Number) : [PRICE_MIN, PRICE_MAX];
        return [min, max];
    });

    const handleValueChange = (newValues: number[]) => {
        setPriceRange(newValues as [number, number]);
    };

    const handleSearch = (event: React.FormEvent) => {
        event.preventDefault();

        router.push(buildTourSearchUrl({
            keyword,
            destinationId: destination !== ALL_FILTER_VALUE ? destination : undefined,
            categoryId: tourType !== ALL_FILTER_VALUE ? tourType : undefined,
            from: date?.from,
            to: date?.to,
            priceRange,
        }));

        toast({
            title: "Searching tours",
            description: "Finding the best tours for you...",
            duration: 2000,
        });
    };

    return (
        <div className="search-form w-full">
            <form onSubmit={handleSearch} className="space-y-4">
                {/* Search Keyword */}
                <div className="form-group">
                    <label htmlFor="tour-search-keyword" className="block text-sm font-medium mb-2">Search Keyword</label>
                    <input
                        id="tour-search-keyword"
                        type="search"
                        placeholder="Search by keyword"
                        className="w-full h-10 bg-background border border-input px-4 py-2 rounded-md text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                    />
                </div>

                {/* Choose Destination */}
                <div className="form-group">
                    <label className="block text-sm font-medium mb-2">Destination</label>
                    <Select value={destination} onValueChange={setDestination}>
                        <SelectTrigger className="w-full h-10" aria-label="Destination">
                            <SelectValue placeholder="Select destination" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ALL_FILTER_VALUE}>All destinations</SelectItem>
                            {destinations.map((dest: { _id?: string; id?: string; name?: string }, index: number) => {
                                const id = dest._id ?? dest.id ?? `dest-${index}`;
                                const name = dest.name ?? "Destination";
                                return (
                                    <SelectItem key={id} value={id}>
                                        {name}
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>
                </div>

                {/* Choose Category (Trip Type) */}
                <div className="form-group">
                    <label className="block text-sm font-medium mb-2">Trip Type</label>
                    <Select value={tourType} onValueChange={setTourType}>
                        <SelectTrigger className="w-full h-10" aria-label="Trip type">
                            <SelectValue placeholder="Select trip type" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value={ALL_FILTER_VALUE}>All types</SelectItem>
                            {categories.map((cat: { _id?: string; id?: string; name?: string }, index: number) => {
                                const id = cat._id ?? cat.id ?? `cat-${index}`;
                                const name = cat.name ?? "Category";
                                return (
                                    <SelectItem key={id} value={id}>
                                        {name}
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>
                </div>

                {/* Trip Start/End Range */}
                <div className="form-group">
                    <label className="block text-sm font-medium mb-2">Travel Dates</label>
                    <div className="grid gap-2">
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button
                                    variant={"outline"}
                                    className={cn(
                                        "w-full justify-start text-left font-normal h-10",
                                        !date?.from && "text-muted-foreground"
                                    )}
                                >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {date?.from ? (
                                        date.to ? (
                                            <>
                                                {format(date.from, "d MMM yyyy")} -{" "}
                                                {format(date.to, "d MMM yyyy")}
                                            </>
                                        ) : (
                                            format(date.from, "d MMM yyyy")
                                        )
                                    ) : (
                                        <span>Select a date range</span>
                                    )}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-max !animate-none p-0" style={{ width: "max-content", padding: 0, animation: "none" }} align="start">
                                <Calendar
                                    initialFocus
                                    mode="range"
                                    defaultMonth={date?.from}
                                    selected={date}
                                    onSelect={setDate}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>

                {/* Price Range */}
                <div className="form-group">
                    <label className="block text-sm font-medium mb-2">Price Range</label>
                    <div className="px-2">
                        <DualRangeSlider
                            min={0}
                            max={10000}
                            step={10}
                            defaultValue={[0, 100]}
                            value={priceRange}
                            onValueChange={handleValueChange}
                            label={(value: number) => `${value}`}
                            showEditableInputs={true}
                            currency="$"
                            className="py-4"
                        />
                    </div>
                </div>

                {/* Search Button */}
                <Button
                    type="submit"
                    size="lg"
                    className="w-full font-semibold"
                >
                    <SearchIcon className="w-4 h-4 mr-2" />
                    Search
                </Button>
            </form>
        </div>
    );
};

export default TourSearch;

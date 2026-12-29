'use client';

import { useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CheckCircle2, Save, Loader2 } from 'lucide-react';
import { tourEditorTabs } from './tabs';
import { useTourContext } from '@/providers/TourProvider';

/**
 * TourEditorLayout Component
 * 
 * Provides the tab-based layout structure for the tour editor.
 * Features:
 * - Sidebar navigation with tabs
 * - Main content area for tab content
 * - Responsive design (stacked on mobile, side-by-side on desktop)
 * - URL hash-based tab navigation
 * - Sticky sidebar on desktop
 */

interface TourEditorLayoutProps {
    children: React.ReactNode;
    onSave?: () => void;
    saveLabel?: string;
}

export function TourEditorLayout({
    children,
    onSave,
    saveLabel = 'Save Tour'
}: TourEditorLayoutProps) {
    const { isSaving } = useTourContext();


    // Get initial tab from URL hash or default to first tab
    const [activeTab, setActiveTab] = useState(() => {
        if (typeof window !== 'undefined') {
            const hash = window.location.hash.substring(1);
            return hash || tourEditorTabs[0].id;
        }
        return tourEditorTabs[0].id;
    });

    // Update active tab when URL hash changes
    useEffect(() => {
        const handleHashChange = () => {
            const hash = window.location.hash.substring(1);
            if (hash && tourEditorTabs.some(tab => tab.id === hash)) {
                setActiveTab(hash);
            }
        };

        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, []);

    // The section strip scrolls sideways on phones: keep the open section in view.
    const navRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const strip = navRef.current;
        const tab = strip?.querySelector<HTMLElement>('[data-state="active"]');
        if (strip && tab) strip.scrollTo({ left: tab.offsetLeft - (strip.clientWidth - tab.clientWidth) / 2 });
    }, [activeTab]);

    // Update URL hash when tab changes
    const handleTabChange = (tabId: string) => {
        setActiveTab(tabId);
        window.location.hash = tabId;
    };

    return (
        <div className="w-full">
            <Tabs value={activeTab} onValueChange={handleTabChange}>
                <div className="grid grid-cols-1 gap-6 pb-6 lg:grid-cols-[260px_1fr] lg:gap-8">

                    {/* Sidebar Navigation */}
                    <aside className="sticky top-14 z-20 min-w-0 lg:top-18 lg:space-y-6 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto">
                        <Card className="gap-0 border py-0 shadow-sm">
                            <CardContent className="p-2 lg:p-4">
                                <TabsList ref={navRef} className="relative flex flex-col h-auto bg-transparent space-y-1 w-full pt-0 pb-0">
                                    {tourEditorTabs.map((tab) => {
                                        const Icon = tab.icon;
                                        return (
                                            <TabsTrigger
                                                key={tab.id}
                                                value={tab.id}
                                                className="w-full justify-start gap-3 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-none hover:bg-muted transition-colors"
                                            >
                                                <Icon className="h-4 w-4 flex-shrink-0" />
                                                <span className="flex-1 text-left">{tab.title}</span>
                                                {activeTab === tab.id && (
                                                    <CheckCircle2 className="hidden h-4 w-4 flex-shrink-0 text-primary lg:block" />
                                                )}
                                            </TabsTrigger>
                                        );
                                    })}
                                </TabsList>
                            </CardContent>

                            {/* Save Button in Sidebar Footer */}
                            {onSave && (
                                <CardFooter className="hidden border-t px-4 py-4 lg:flex">
                                    <Button
                                        onClick={onSave}
                                        className="w-full"
                                        disabled={isSaving}
                                    >
                                        {isSaving ? (
                                            <>
                                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                Saving...
                                            </>
                                        ) : (
                                            <>
                                                <Save className="mr-2 h-4 w-4" />
                                                {saveLabel}
                                            </>
                                        )}
                                    </Button>
                                </CardFooter>
                            )}
                        </Card>

                        {/* Tab Description (Desktop Only) */}
                        <Card className="hidden lg:block border shadow-sm">
                            <CardContent className="p-4">
                                <div className="space-y-2">
                                    <h3 className="font-semibold text-sm">
                                        {tourEditorTabs.find(t => t.id === activeTab)?.title}
                                    </h3>
                                    <p className="text-sm text-muted-foreground">
                                        {tourEditorTabs.find(t => t.id === activeTab)?.description}
                                    </p>
                                </div>
                            </CardContent>
                        </Card>
                    </aside>

                    {/* Main Content Area */}
                    <main className="min-w-0">
                        {/* Render tab content - children should be TabsContent components */}
                        {children}
                    </main>
                </div>

                {/* Phones and tablets: saving stays in reach however long the form is. */}
                {onSave && (
                    <div className="sticky bottom-0 z-20 -mx-4 -mb-4 border-t bg-background/95 px-4 py-3 backdrop-blur-sm lg:hidden">
                        <Button type="button" onClick={onSave} className="h-11 w-full" disabled={isSaving}>
                            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            {isSaving ? 'Saving...' : saveLabel}
                        </Button>
                    </div>
                )}
            </Tabs>
        </div>
    );
}

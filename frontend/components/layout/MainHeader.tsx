'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Menu, X, Search, User, Loader2 } from 'lucide-react';
import { ModeToggle } from '@/components/ui/ModeToggle';
import Logo, { MobileLogo } from '@/components/icons/Logo';
import { useRole } from '@/lib/hooks/useRole';
import { useAuth } from '@/lib/hooks/useAuth';
import { ContentContainer } from './PublicLayoutClient';
import { NotificationBell } from './NotificationBell';
import { cn } from '@/lib/utils';

const menuItems = [
    { id: 'home', title: 'Home', url: '/' },
    { id: 'tours', title: 'Tours', url: '/tours' },
    { id: 'about', title: 'About Us', url: '/about' },
    { id: 'contact', title: 'Contact Us', url: '/contact' },
];

interface MainHeaderProps {
    onSearchToggle: () => void;
    /** On a phone, only the logo, theme button and menu, and it scrolls away with the page. */
    plainOnPhone?: boolean;
}

export function MainHeader({ onSearchToggle, plainOnPhone = false }: MainHeaderProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [isHeaderFixed, setIsHeaderFixed] = useState(false);
    const [avatarUrl] = useState<string | null>(null);
    const [isLoadingAvatar] = useState(false);
    const [showUserMenu, setShowUserMenu] = useState(false);
    const pathname = usePathname();
    const headerRef = useRef<HTMLDivElement>(null);

    // Use centralized role hook; AuthBootstrap (in root layout) fetches /users/me on public routes so header shows correct state after 404 or full load
    const { isAuthenticated, isHydrated, userId, isAdminOrSeller, canAccessDashboard: userCanAccessDashboard } = useRole();
    const { logout } = useAuth();

    useEffect(() => {
        const handleScroll = () => {
            if (window.scrollY >= 40) {
                setIsHeaderFixed(true);
            } else {
                setIsHeaderFixed(false);
            }
        };

        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    // Close mobile menu when clicking outside
    useEffect(() => {
        if (!isOpen) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (headerRef.current && !headerRef.current.contains(target)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isOpen]);

    const handleLogout = async () => {
        await logout();
    };

    return (
        <>
            {/* Placeholder when header is fixed */}
            {isHeaderFixed && <div className={cn('h-[76px] w-full', plainOnPhone && 'max-md:hidden')} />}

            <nav
                ref={headerRef}
                id="main-header"
                className={cn(
                    'z-50 w-full border-t-2 border-primary bg-secondary text-secondary-foreground transition-all duration-200',
                    isHeaderFixed ? 'fixed top-0 h-[60px] shadow-lg' : 'relative h-[76px]',
                    plainOnPhone && 'max-md:relative max-md:h-[60px] max-md:border-t-0 max-md:bg-background max-md:shadow-none max-md:transition-none',
                )}
            >
                <ContentContainer className="h-full px-4">
                    <div className="relative flex items-center justify-between h-full">
                        {/* Mobile menu button */}
                        <div className={cn('absolute inset-y-0 z-10 flex items-center md:hidden', plainOnPhone ? 'right-0' : 'left-0')}>
                            <button
                                onClick={() => setIsOpen(!isOpen)}
                                className="inline-flex items-center justify-center rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary"
                            >
                                <span className="sr-only">Open main menu</span>
                                {isOpen ? (
                                    <X className="block h-6 w-6" aria-hidden="true" />
                                ) : (
                                    <Menu className="block h-6 w-6" aria-hidden="true" />
                                )}
                            </button>
                        </div>

                        {/* Logo - Mobile (beside the menu button) */}
                        <div className={cn('flex flex-1 justify-start md:hidden', plainOnPhone ? 'pl-1' : 'pl-9')}>
                            <Link href="/" className="flex items-center">
                                <MobileLogo
                                    // Signed-in visitors have two more buttons beside it.
                                    className={`h-auto transition-all duration-200 ${isHydrated && isAuthenticated ? 'w-[76px] min-[350px]:w-[96px] min-[380px]:w-[124px]' : 'w-[96px] min-[350px]:w-[124px] min-[380px]:w-[156px]'}`}
                                />
                            </Link>
                        </div>

                        {/* Logo - Desktop */}
                        <div className="flex shrink-0 items-center hidden md:block">
                            <Link href="/" className="flex items-center">
                                <Logo
                                    width={isHeaderFixed ? 189 : 234}
                                    height={isHeaderFixed ? 50 : 62}
                                    className="transition-all duration-200"
                                />
                            </Link>
                        </div>

                        {/* Desktop Navigation */}
                        <div className="flex flex-1 items-center justify-center md:items-stretch md:justify-end">
                            <div className="hidden md:ml-6 md:block">
                                <div className="flex space-x-4">
                                    {menuItems.map((item) => (
                                        <Link
                                            key={item.id}
                                            href={item.url}
                                            className={`hover:bg-primary/10 hover:text-primary rounded-md px-3 ${isHeaderFixed ? 'py-1' : 'py-2'
                                                } text-sm font-medium transition-all duration-200 ${pathname === item.url ? 'bg-primary text-primary-foreground' : ''
                                                }`}
                                        >
                                            {item.title}
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Right side buttons */}
                        <div className={cn('absolute inset-y-0 right-0 flex items-center md:static md:inset-auto md:ml-6 md:pr-0', plainOnPhone ? 'pr-11' : 'pr-2')}>
                            {/* Theme Toggle */}
                            <ModeToggle />

                            {isHydrated && isAuthenticated ? (
                                <>
                                    {/* Notifications */}
                                    <NotificationBell userId={userId} />

                                    {/* User Menu */}
                                    <div className="relative ml-3">
                                        <button
                                            onClick={() => setShowUserMenu(!showUserMenu)}
                                            className="relative flex rounded-full bg-primary/20 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-secondary"
                                        >
                                            <span className="sr-only">Open user menu</span>
                                            {isLoadingAvatar ? (
                                                <div className="h-8 w-8 rounded-full bg-primary/30 flex items-center justify-center">
                                                    <Loader2 className="h-5 w-5 text-primary animate-spin" />
                                                </div>
                                            ) : avatarUrl ? (
                                                <Image
                                                    width={32}
                                                    height={32}
                                                    alt="User avatar"
                                                    src={avatarUrl}
                                                    className="h-8 w-8 rounded-full object-cover"
                                                />
                                            ) : (
                                                <div className="h-8 w-8 rounded-full bg-primary/30 flex items-center justify-center">
                                                    <User className="h-5 w-5 text-primary" />
                                                </div>
                                            )}
                                        </button>

                                        {/* Dropdown Menu */}
                                        {showUserMenu && (
                                            <div className="absolute right-0 z-10 mt-2 w-48 origin-top-right rounded-md bg-card py-1 shadow-lg ring-1 ring-border">
                                                {/* Only show Dashboard link for authorized roles */}
                                                {userCanAccessDashboard ? (
                                                    <>
                                                        <Link
                                                            href="/dashboard"
                                                            className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                            onClick={() => setShowUserMenu(false)}
                                                        >
                                                            Dashboard
                                                        </Link>
                                                        <Link
                                                            href="/dashboard/profile"
                                                            className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                            onClick={() => setShowUserMenu(false)}
                                                        >
                                                            Your Profile
                                                        </Link>
                                                    </>
                                                ) : (
                                                    <Link
                                                        href="/account"
                                                        className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                        onClick={() => setShowUserMenu(false)}
                                                    >
                                                        My account
                                                    </Link>
                                                )}
                                                <Link
                                                    href={userCanAccessDashboard ? '/booking' : '/account?tab=bookings'}
                                                    className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                    onClick={() => setShowUserMenu(false)}
                                                >
                                                    My Bookings
                                                </Link>
                                                <Link
                                                    href="/enquiry"
                                                    className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                    onClick={() => setShowUserMenu(false)}
                                                >
                                                    My Enquiries
                                                </Link>
                                                {isAdminOrSeller && (
                                                    <Link
                                                        href="/dashboard/settings"
                                                        className="block px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                        onClick={() => setShowUserMenu(false)}
                                                    >
                                                        Settings
                                                    </Link>
                                                )}
                                                <button
                                                    onClick={handleLogout}
                                                    className="block w-full text-left px-4 py-2 text-sm hover:bg-accent hover:text-accent-foreground"
                                                >
                                                    Sign out
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </>
                            ) : (
                                <Link
                                    href="/auth/login"
                                    className={cn('ml-3 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90', plainOnPhone && 'max-md:hidden')}
                                >
                                    Login
                                </Link>
                            )}

                            {/* Search Icon */}
                            <button type="button" aria-label="Search tours" className={cn('ml-1 flex h-11 w-11 cursor-pointer items-center justify-center', plainOnPhone && 'max-md:hidden')} onClick={onSearchToggle}>
                                <Search />
                            </button>
                        </div>
                    </div>
                </ContentContainer>

                {/* Mobile menu */}
                {isOpen && (
                    <div className="md:hidden absolute top-full left-0 right-0 bg-secondary border-t border-border shadow-lg z-50">
                        <div className="space-y-1 px-2 pb-3 pt-2">
                            {menuItems.map((item) => (
                                <Link
                                    key={item.id}
                                    href={item.url}
                                    className={`text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium ${pathname === item.url ? 'bg-primary text-primary-foreground' : ''
                                        }`}
                                    onClick={() => setIsOpen(false)}
                                >
                                    {item.title}
                                </Link>
                            ))}
                            {/* Add auth links for mobile */}
                            {isHydrated && isAuthenticated ? (
                                <>
                                    {userCanAccessDashboard ? (
                                        <>
                                            <Link
                                                href="/dashboard"
                                                className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                                onClick={() => setIsOpen(false)}
                                            >
                                                Dashboard
                                            </Link>
                                            <Link
                                                href="/dashboard/profile"
                                                className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                                onClick={() => setIsOpen(false)}
                                            >
                                                Profile
                                            </Link>
                                        </>
                                    ) : (
                                        <Link
                                            href="/account"
                                            className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                            onClick={() => setIsOpen(false)}
                                        >
                                            My account
                                        </Link>
                                    )}
                                    <Link
                                        href={userCanAccessDashboard ? '/booking' : '/account?tab=bookings'}
                                        className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                        onClick={() => setIsOpen(false)}
                                    >
                                        My Bookings
                                    </Link>
                                    <Link
                                        href="/enquiry"
                                        className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                        onClick={() => setIsOpen(false)}
                                    >
                                        My Enquiries
                                    </Link>
                                    <button
                                        onClick={() => {
                                            setIsOpen(false);
                                            handleLogout();
                                        }}
                                        className="w-full text-left text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                    >
                                        Sign out
                                    </button>
                                </>
                            ) : (
                                <Link
                                    href="/auth/login"
                                    className="text-secondary-foreground hover:bg-accent hover:text-accent-foreground block rounded-md px-3 py-2 text-base font-medium"
                                    onClick={() => setIsOpen(false)}
                                >
                                    Login
                                </Link>
                            )}
                        </div>
                    </div>
                )}
            </nav>
        </>
    );
}

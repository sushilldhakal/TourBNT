'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { TopHeader } from './TopHeader';
import { MainHeader } from './MainHeader';
import { MenuBarSearch } from '../search/MenuBarSearch';

export function Navigation() {
    const [headerSearch, setHeaderSearch] = useState(false);
    // The home page on a phone opens with its own search and tab bar, so its header is only the logo and menu.
    const plainOnPhone = usePathname() === '/';

    const handleSearch = () => {
        setHeaderSearch(!headerSearch);
    };

    return (
        <div className="relative">
            <div className={plainOnPhone ? 'max-md:hidden' : undefined}><TopHeader /></div>
            <MainHeader onSearchToggle={handleSearch} plainOnPhone={plainOnPhone} />
            <MenuBarSearch headerSearch={headerSearch} handleSearch={handleSearch} />
        </div>
    );
}

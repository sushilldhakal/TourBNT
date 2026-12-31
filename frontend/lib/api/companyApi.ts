/**
 * Company API endpoints
 */

import type { CompanyInfo } from '@/types/company';

// TODO(launch): placeholder contact details — replace the address, phone and social links with the real ones.
export const mockCompanyInfo: CompanyInfo = {
    companyName: "TourBnT",
    description: "Discover the world with TourBnT - your trusted partner for unforgettable travel experiences and adventures around the globe.",
    contactPhone: "+61 433 926 079",
    contactEmail: "support@tourbnt.com",
    address: "123 Travel Lane, Sydney, NSW 2000, Australia",
    resources: [
        { title: "Travel Guides", link: "/blog" },
        { title: "Tour Packages", link: "/tours" },
        { title: "Destinations", link: "/destinations" },
        { title: "Tour Operators", link: "/agencies" },
        { title: "Hotels, Guides & Services", link: "/partners/hotel" }
    ],
    quickLinks: [
        { title: "About Us", link: "/about" },
        { title: "Help Center", link: "/help" },
        { title: "Contact Us", link: "/contact" },
        { title: "Cancellation & Refund Policy", link: "/refund-policy" }
    ],
    socialMedia: [
        { platform: "Facebook", link: "https://facebook.com/tourbnt", icon: "facebook" },
        { platform: "Twitter", link: "https://twitter.com/tourbnt", icon: "twitter" },
        { platform: "Instagram", link: "https://instagram.com/tourbnt", icon: "instagram" },
        { platform: "LinkedIn", link: "https://linkedin.com/company/tourbnt", icon: "linkedin" }
    ]
};

export const getCompanyInfo = async (): Promise<CompanyInfo> => {
    try {
        // Static for now (no backend endpoint yet); resolve immediately so the footer never waits.
        return mockCompanyInfo;
    } catch (error) {
        if (error instanceof Error) {
            throw new Error(`Error fetching company info: ${error.message}`);
        } else {
            throw new Error(`Error fetching company info: ${String(error)}`);
        }
    }
};

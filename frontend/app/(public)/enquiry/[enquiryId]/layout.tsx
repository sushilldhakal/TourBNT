import { SHELL_ID } from '@/lib/staticPages';

// Built once; the worker puts the real id in when the page is opened (see lib/staticPages.ts).
export const generateStaticParams = () => [{ enquiryId: SHELL_ID }];

export default function Layout({ children }: { children: React.ReactNode }) {
    return children;
}

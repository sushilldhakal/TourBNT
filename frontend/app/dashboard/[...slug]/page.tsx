import DashboardNotFound from '../not-found';

/** The worker answers every unknown /dashboard address with this page, so it keeps the dashboard around it. */
export const generateStaticParams = () => [{ slug: ['not-found'] }];

export default function DashboardCatchAll() {
    return <DashboardNotFound />;
}

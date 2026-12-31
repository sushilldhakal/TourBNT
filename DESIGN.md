# TourBnT design guide

For anyone (person or agent) changing how TourBnT looks. The public pages are live from `main` at
https://tourbnt.com. Read this, open the live site, then read the files named here before you design anything.

## Rules from the owner

1. Improve the existing design. Do not replace it with a new one.
2. Do not drop features or animations. Before changing a page, list what it has (header search and its
   animation, the subscribe drawer fixed at the bottom, sliders, auto-changing sections) and keep all of it.
3. Check phone and desktop, light and dark.
4. Pushing or merging to `main` deploys tourbnt.com at once. Work on a branch, open a pull request, and get
   the owner's yes before merging.

## What is done

| Part | State | Where |
| --- | --- | --- |
| Home page | Done (PR #15) | `frontend/components/home/` |
| Tours list, single tour, destinations, categories, blog, agencies, partners, about, contact, help, legal, apply pages | Done (PR #16) | `frontend/app/(public)/`, `frontend/components/tours/` |
| Cart, checkout, confirmation, bookings, account, enquiry, profile, sign-in, invoice, partner profile, unsubscribe, error pages | Done (PR #17 and #20) | `frontend/components/{cart,checkout,confirmation,account}/`, `frontend/app/auth/` |
| Mobile app, including its dashboard | Done, in the website's colours and fonts | `mobile/` |
| Website dashboard (`/dashboard`) | Done (PR #18) | `frontend/app/dashboard/`, `frontend/components/dashboard/`, `frontend/app/dashboard.css` |

`gh pr view 15` to `18` and `20` show what changed and why.

## Website: colour and type

- Colours are tokens in `frontend/app/globals-optimized.css`. Use the Tailwind names (`bg-primary`,
  `text-muted-foreground`, `border-border`), not hex values, so dark mode keeps working.
- Primary is sky blue. Public pages sit inside `.public-site`, which deepens it to `#0a72b0` in light mode so
  white button labels and blue links are readable. The dashboard sets its own colours in `frontend/app/dashboard.css`.
- Accent is warm coral, for highlights. Status colours always come with words, never colour alone.
- Headings (`h1` to `h3`) are Fraunces. Everything else is Nunito Sans. Both load in `frontend/app/layout.tsx`.

## Logo

The name is written **TourBnT** (Book n Travel). The logo is a plane pulling prayer flags over the Himalayas, forming a T.
`frontend/components/icons/Logo.tsx` has `Logo` (wide screens), `MobileLogo` (phones: app icon and name) and
`LogoIcon` (the icon alone). Browser tab and home screen icons are in `frontend/app/` and `frontend/public/icons/`,
the phone app's in `mobile/assets/images/`.

## Website: how a page is built

- Every inner public page opens with `PageBanner` (photo, title, breadcrumb), then `PageBody`. Both are in
  `components/layout/PageBanner.tsx`. `ContentContainer` keeps content on the header and footer's grid line.
- Section titles use `SectionHeading`: a bold title with a blue icon in front.
- Panels and cards are `rounded-xl border`. Quiet panels use `bg-secondary/60`.
- Photo cards have a dark gradient at the bottom with white text on it, and zoom slightly on hover.

Reuse these from `frontend/components/common/` before writing a new component:

| Component | Use |
| --- | --- |
| `SectionHeading` | Section titles |
| `PhotoCard` | Destination and category tiles |
| `EmptyState` | Nothing to show, with a way forward |
| `LoadingState` | Waiting for data |
| `StatusPill` | Booking, payment, review and enquiry status |
| `Price` | Any price; converts to the visitor's currency |

Buttons, inputs, dialogs and the like are in `frontend/components/ui/`.

## Website: phones

- The home page has its own top on phones, `components/mobile/MobileHome.tsx`: search, trip types, places, then a row of
  tours for each trip type (`lib/tourRows.ts` picks them). Wide screens keep the photo slider and search panel.
- `components/mobile/TripSearch.tsx` is the phone search on the home and tours pages: one button that asks where, when
  and who, one at a time, and counts the matching trips.
- `components/mobile/MobileTabBar.tsx` is the bar at the bottom of browsing pages. A page with its own bottom bar, like
  a tour, goes without.

## Website: motion

- Respect reduced motion: `useReducedMotion` (`frontend/lib/hooks/useReducedMotion.ts`) or `motion-reduce:`.
- Anything that changes by itself pauses on hover and keyboard focus. `components/home/ExploreShowcase.tsx` is the example.
- The subscribe drawer is `components/layout/SubscriberBanner.tsx`: it stays fixed behind the footer, which lifts off it like a drawer.
- The animated header search is `components/search/MenuBarSearch.tsx`; the header is `components/layout/MainHeader.tsx`.

## Tour route map

`components/tours/ItineraryMap.tsx` draws what `server-rs/src/route_map.rs` finds. Pins are numbered by day: 1, 2, 3, or
1A and 1B when two itinerary entries have the same day label. A place is looked up by its destination name.

## Website dashboard

- Page title: `DashboardCardHeader` (picks the page's icon from the menu). Numbers: `StatCard`. Status: `StatusBadge`,
  both in `components/dashboard/home/HomeShared.tsx`. Empty lists: `components/dashboard/shared/EmptyState.tsx`.
- Use `Table` from `components/ui/table.tsx` for every table. On phones `dashboard.css` turns its rows into cards.
- Headings use Nunito Sans here, not Fraunces.

## Mobile app

- Theme: `mobile/src/theme/index.ts`. Its colours are the website's; change both together. Use `useTheme()`, `space`,
  `radius` and `font`. Touch targets are at least 48px.
- Text: always `components/Text.tsx`. Headings are Fraunces and the rest Nunito Sans; `kind="figure"` is for prices.
  Dashboard screens (`src/app/work/`) use Nunito Sans for headings too, as on the website.
- `SectionTitle` with an icon, `PhotoTile` for places and categories, `TourCard`, `Pill` for status, `Empty`.
- The prayer flags and the mountain drawing belong to the app. Keep them.

## Before you write website code

This Next.js version differs from older ones. Read the relevant guide in `node_modules/next/dist/docs/` first.

## Home page canvas

The editable home page design is at https://claude.ai/artifact/1WcgtBzHPTBiZAGCkKXMgN. It is private to the
owner's Claude account and covers the home page only. Where it and the code differ, the code is right.

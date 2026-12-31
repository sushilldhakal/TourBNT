# TourBnT mobile app

The app for Android and iPhone, in React Native with Expo. It uses the same API and the same accounts as the website.

Travellers can browse and search tours, book with or without an account, follow a trip day by day (also without a connection), cancel, read the invoice, save tours, write reviews, message operators and read the stories.

Admins, tour operators, hotels, guesthouses, restaurants, guides, transport companies and advertisers get a Dashboard tab after signing in, with the pages their role has in the website's dashboard.

## Run it

```sh
cd mobile
npm install
cp .env.example .env.local   # then set the address of your API
npm start                    # scan the code with Expo Go, or press a / i / w
```

This folder has its own `package.json` and is not one of the root npm workspaces: the website is on React 18 and Expo needs React 19. Types and date helpers come straight from `../shared/src`.

On a real phone `localhost` is the phone itself, so set `EXPO_PUBLIC_API_URL` to your computer's address, such as `http://192.168.1.20:8000`. In the browser (`w`) the API must allow the page: add `http://localhost:8081` to the API's `FRONTEND_DOMAIN`.

| Setting | What it is |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Where the API is, without `/api/v1` |
| `EXPO_PUBLIC_SITE_URL` | The website, for shared links and the terms |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY` | Needed when the API has `TURNSTILE_SECRET_KEY`; without it nobody can sign in from the app. Use the website's key |

These values are built into the app and can be read by anyone who has it. Never put a secret here.

## Check it

```sh
npm run typecheck && npm run lint && npm test
npm run doctor
```

## Where things are

- `src/app` – one file per screen; the path is the route
- `src/app/work` – the dashboard, with the website's paths (`/dashboard/tours` there is `/work/tours` here)
- `src/features` – the bigger parts those screens are made of
- `src/api` – every call to the API and the shapes it returns; `src/api/work` for the dashboard
- `src/lib/access.ts` – which role sees which page; keep it equal to the website's `dashboardAccess.ts`. The API checks every request too
- `src/lib` – dates, prices, text and money, without any React; tested in `logic.test.ts`
- `src/store` – who is signed in, saved tours, bookings made without an account
- `src/components`, `src/theme` – the design: prayer-flag colours, light and dark

## Good to know

- **Sign in** uses the API's httpOnly cookie, kept by the phone's own cookie store. The app never sees the token.
- **Prices** on the booking screens always come from `POST /bookings/quote`. The app works out only the "from" price on cards.
- **Texts** of tours and stories are saved in the website editor's own format. Tables and embedded videos are kept but can only be changed on the website.
- **Photos**: the app asks for the photo library only when someone adds a picture.
- **Offline**: trips, saved tours, messages and the front page are kept on the phone for 30 days. Personal things are removed when you sign out.

## Publish it

You need an Expo account, a Google Play account and an Apple Developer account.

```sh
npx eas-cli build:configure
npx eas-cli env:create      # the three settings above, for production
npx eas-cli build --platform all
npx eas-cli submit
```

The app ID is `com.tourbnt.app` in `app.config.ts`. Change it before the first upload if you want another one; afterwards it is fixed.

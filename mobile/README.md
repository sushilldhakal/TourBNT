# TourBNT mobile app

The traveller app for Android and iPhone, in React Native with Expo. It uses the same API and the same accounts as the website.

Travellers can browse and search tours, book with or without an account, follow a trip day by day (also without a connection), cancel, read the invoice, save tours, write reviews, message operators and read the stories. Sellers, partners and admins keep using the dashboard on the website; the app links to it.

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
| `EXPO_PUBLIC_SITE_URL` | The website, for shared links, terms and the dashboard |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY` | Needed when the API has `TURNSTILE_SECRET_KEY`; without it nobody can sign in from the app. Use the website's key |

These values are built into the app and can be read by anyone who has it. Never put a secret here.

## Check it

```sh
npm run typecheck && npm run lint && npm test
npm run doctor
```

## Where things are

- `src/app` – one file per screen; the path is the route
- `src/api` – every call to the API and the shapes it returns
- `src/lib` – dates, prices, text and money, without any React; tested in `logic.test.ts`
- `src/store` – who is signed in, saved tours, bookings made without an account
- `src/components`, `src/theme` – the design: prayer-flag colours, light and dark

## Good to know

- **Sign in** uses the API's httpOnly cookie, kept by the phone's own cookie store. The app never sees the token.
- **Prices** on the booking screens always come from `POST /bookings/quote`. The app works out only the "from" price on cards.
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

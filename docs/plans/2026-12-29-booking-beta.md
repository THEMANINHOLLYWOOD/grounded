# Grounded: book, track and keep everything (beta plan)

29 December 2026. Nothing here is live. It is built on a `beta` branch until Andres says otherwise.

## The idea

Say what you want ("table for six Friday", "haircut near me Tuesday", "F1 Portugal with 5 friends"). Grounded finds it, books it
where it is allowed to, and keeps every booking in one place, whoever sold it.

## What is really possible

No single key reaches every business, and some big platforms do not let outside apps book. So each booking takes the best of four ways.
The person sees one button and one kind of card; only the wording of the button changes.

| Way | Button | What happens |
|---|---|---|
| 1. Direct | Book | Grounded books it and gets the confirmation |
| 2. Hand-off | Continue on Airbnb | Their site opens, filled in where it allows; the person pays there and the booking is added to Grounded |
| 3. Request | Ask for this time | Grounded writes the message; the person sends it or taps to call. It stays "waiting" until the business answers |
| 4. Add | Add a booking | Paste, photograph or forward any confirmation; Grounded reads it |

Way 4 works for every business from day one, so it comes first.

### Platform by platform

| Platform | Way | Why |
|---|---|---|
| Flights, United included where offered | Direct | Duffel sells flights by API: $3 an order, $2 a paid extra [1]. Free practice airline [2]. Which airlines we get must be checked |
| Hotels | Direct after approval | Duffel Stays needs an access request; it has practice hotels [3] |
| Airbnb | Hand-off | API only for its own programmes, and use that competes with Airbnb is barred without special terms [4] |
| Booking.com | Hand-off | Needs a managed partner contract [5] |
| Homes to rent | Listings inside, tour by request | Zillow offers outside apps no listing search or tour booking [6]. RentCast sells rental listings: 50 requests a month free, then from $74 a month [7] |
| Restaurants | Hand-off, or call | OpenTable access is by partner agreement (secondary sources; its own page could not be read) |
| Tickets | Search inside, hand-off to buy | Ticketmaster search is open, 5,000 calls a day; buying is only for its existing distribution partners [8] |
| Rides | Direct after approval | Uber can book for guests without an account and has a practice mode; needs a permission from Uber [9] |
| Haircuts, doctors, studios | Direct where the calendar is open, otherwise request | Cal.com allows public booking by API [10]. Square can too, for shops that use it; shop permission still to be confirmed [11] |
| Every other business | Request or call | Found through Google |

## The Google key

Two Google products sound alike. We need the first.

- **Places API (New)** finds any business with its phone, website and hours. **This is the key to get.**
  - Search: 5,000 free a month, then $32 per 1,000. Phone, website and hours: 1,000 free a month, then $20 per 1,000 [12].
  - Only Google's place ID may be kept for good; coordinates for 30 days. Names, addresses and reviews may not be copied into our store, and
    "Google Maps" must be shown with them [13]. A saved appointment therefore keeps the ID plus what the person or the business typed.
  - Whether these results may appear on a map that is not Google's was not settled by the pages read. Until it is, they appear in a list, not as
    pins on Grounded's map.
- **Business Profile API** only manages businesses you own or represent, after a profile has been verified and active for 60 days [14].
  It cannot find or book anyone else. Not needed.

Getting the key (Andres, in Google Cloud): new project, billing on, enable "Places API (New)", create a key, restrict it to that one API, set a
daily limit. Paste it straight into Vercel as `GOOGLE_PLACES_KEY`, ticking **Preview only**. Never in chat.

## What we build

**One screen, "Booked".** Next thing on top, then a line of days: flight, room, ride, table, haircut. Every card has the same four things: when,
where, status, and the one action that matters now (check in, directions, call, cancel). Trips group cards; friends see what is shared.

**One record for everything.** Kind, title, start, end, place, who is going, price, seller, confirmation code, how to cancel, status
(`idea`, `waiting`, `booked`, `changed`, `cancelled`, `done`) and which way it was booked. A new platform is one small file with
`search`, `price`, `book`, `cancel` and `check`; anything it cannot do falls to the next way. The screen never changes for a new platform.

**Nothing is bought by accident.** The AI may search and fill in. Only a person's tap on a screen showing the final price, the seller and the
cancellation rule can buy. Each tap carries one ID, so a double tap or a retry cannot buy twice. "Booked" appears only once the seller confirms.

**Storage.** Today Grounded has a small Redis store, shared with three other projects, and no accounts. Real bookings hold names, birthdays and codes, so they
need a real database (Neon Postgres, free plan, through Vercel [15]) and a sign-in. Practice bookings can use the store with a `beta:` prefix.
Card numbers never touch Grounded, and none of this reaches PostHog.

## Steps

Each ends in something to try on a phone.

1. **A place to test.** `beta` branch with its own private Vercel address, its own keys, and a visible "Practice" mark.
   *Done when:* a practice booking cannot reach the live site or its data.
2. **Booked.** The screen, the record, and adding by paste, photo or PDF. Hand-offs from the trip planner come back as cards. No new key.
   *Done when:* the F1 Portugal trip can be kept with a flight, a room, a table and a race ticket from four sellers.
3. **Flights, start to finish.** Search, traveller details, final price, book, change, cancel, on Duffel's practice airline.
   *Needs:* a Duffel account and its test key.
   *Done when:* double taps, a price that moved, a sold-out seat and a lost connection all end correctly.
4. **Any business.** Find it, see hours, call or send the written request, track the answer; book directly where the calendar is open.
   *Needs:* the Google key.
5. **Rooms, rides, homes.** Practice hotels, Uber's practice mode, rental listings with tour requests.
   *Needs:* yes from Duffel Stays and Uber, a RentCast key.
6. **Sign-in and the database**, then a few invited friends.
7. **Real money.** Only after everything below is settled.

## Before real money

- **Who charges the card.** Duffel's own card product and its ready-made checkout are closed to new customers [16][17]. The likely way is Stripe
  charging the person and Duffel being paid from a balance. That would make Grounded responsible for refunds and disputes. Ask Duffel first.
- **California.** Sellers of travel must register with the Attorney General before operating [18]. Ask a lawyer whether and how this applies.
- **A company** to sign the contracts, plus terms, a refund rule and someone who answers when a trip breaks.
- **AI phone calls are left out.** US rules treat AI voices as artificial voices; calling businesses for someone needs a lawyer's answer first.

## What only Andres can do

| When | What |
|---|---|
| Step 3 | Open a Duffel account, put the **test** key in Vercel (Preview only) as `DUFFEL_TOKEN` |
| Step 4 | The Google key above |
| Step 5 | Ask for Duffel Stays and Uber guest rides; RentCast key |
| Step 7 | Company, lawyer, Stripe |

Steps 1 and 2 need nothing.

## Not known yet

Which airlines Duffel would give us, what it asks before going live, Duffel's and Expedia's exact terms, and OpenTable's current rules. Prices were read on
29 December 2026 and change.

## Sources

1. https://duffel.com/pricing
2. https://duffel.com/docs/api/overview/test-mode
3. https://duffel.com/docs/guides/getting-started-with-stays
4. https://www.airbnb.com/terms/api
5. https://developers.booking.com/demand/docs/getting-started/prerequisites
6. https://www.zillowgroup.com/developers/rentals
7. https://www.rentcast.io/api
8. https://developer.ticketmaster.com/products-and-docs/apis/partner/
9. https://developer.uber.com/docs/guest-rides/introduction
10. https://cal.com/docs/api-reference/v2/introduction
11. https://developer.squareup.com/docs/bookings-api/what-it-is
12. https://developers.google.com/maps/billing-and-pricing/pricing
13. https://developers.google.com/maps/documentation/places/web-service/policies
14. https://developers.google.com/my-business/content/prereqs
15. https://vercel.com/marketplace/neon
16. https://duffel.com/docs/api/payment-intents/confirm-payment-intent
17. https://duffel.com/docs/guides/duffel-links
18. https://oag.ca.gov/travel/faqs

## Built on 29 December (branch `beta`)

Steps 1 to 3 in practice form. `/booked` is the overview; `api/book.js` keeps the orders, `api/_sell.js` talks to the airline, `api/_pay.js` to the bank.

- **Price hold.** Only what the airline itself guarantees is called held, with the time it ends. Otherwise the page says that the price can change.
- **Paying.** Stripe's own page (Link, cards, Apple Pay, Google Pay). The money is reserved, the ticket is made, then the money is taken. Plaid is not
  needed: Link is part of Stripe's page, and a bank transfer cannot be reserved first and taken later.
- **A silent airline** is asked again, never sent the order again. After three hours without a ticket the money is let go.
- **Open before real money:** somebody who pays and never comes back is only finished when they open Booked again (a Stripe webhook or a schedule has to do it);
  one adult per booking; no passport documents; orders sit in the shared store for 90 days, not in a database with sign-in.

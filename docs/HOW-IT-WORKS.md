# How Calis Delice works

**The customer picks food and a pickup time. The server checks that there is room. Then it saves the order.**

The website can show what is left, but only the server decides.

[Try the bakery](https://calis-delis.vercel.app)

The bakery is fictional. Nothing is for sale, and all data is made up.

## The two parts

| Part | Its job |
|---|---|
| [Website](https://github.com/bluVshal/calis_delis_front) | Shows the menu, basket and pickup times |
| Server (this project) | Checks each order and saves it |

## The rules

| Rule | Limit |
|---|---|
| Opening days | Tuesday to Sunday, 07:00 to 17:00 |
| Pickup time | 30 minutes, for up to 4 orders |
| Each item | A fixed number per day, such as 4 chocolate cakes |
| Bread and pastries | Order at least 12 hours before |
| Cakes | Order at least 48 hours before |

All times are Mauritius time.

## From basket to order

```mermaid
flowchart TD
    A[Customer picks items and a pickup time] --> S{Is this order already saved?}
    S -- Yes, the same --> T[Send back the first order]
    S -- Yes, but changed --> X
    S -- No --> B[Server locks the pickup time]
    B --> C[Server locks the items]
    C --> D{Is there enough notice?}
    D -- No --> X[Refuse and say why]
    D -- Yes --> E{Is there a free place?}
    E -- No --> X
    E -- Yes --> F{Are there enough items left?}
    F -- No --> X
    F -- Yes --> G[Work out the price and save the order]
    G --> H[Hold the place and the items]
    H --> I[Customer pays]
    I --> J[Order is confirmed]
```

A **lock** makes other orders for the same thing wait. If an order is refused, nothing is saved.

## A real example

These results were recorded on 3 December 2026, on a test computer. The pickup time was Tuesday 8 December at 07:00.

### 1. An order that worked

| Item | Usual price | Offer price | Quantity | Total |
|---|---|---|---|---|
| Napolitaine | Rs 30 | Rs 27 | 2 | Rs 54 |
| Chocolate celebration cake | Rs 850 | Rs 782 | 1 | Rs 782 |
| **To pay** | | | | **Rs 836** |

| Left | Before | After |
|---|---|---|
| Places at 07:00 | 4 | 3 |
| Napolitaines that day | 36 | 34 |
| Chocolate cakes that day | 4 | 3 |

### 2. Two orders that were refused

| Order | Server's answer |
|---|---|
| 4 chocolate cakes, when 3 were left | "Only 3 Chocolate celebration cake left for that day." |
| A cake with too little notice | "Your basket has an item that needs 2 days' notice. Please choose a later pickup." |

### 3. Many customers at the same moment

| Test | Accepted | Refused |
|---|---|---|
| 10 customers want the same empty pickup time (4 places) | 4 | 6 |
| 6 customers want the last 4 chocolate cakes, at different times that day | 4 | 2 |

### 4. The connection drops

The order was saved, but the website did not get the answer. The customer then tried again.

| The customer | Result |
|---|---|
| Sends the same order again | One order saved |
| Reloads the page, then sends it again | One order saved |
| Picks another time, then sends it | "Your first order was already saved. Please check it before placing another." |

## Why it works this way

**Why does each order have an id?** The website makes the id. If the same id arrives again, the server knows it is the same order.

**Why does the id stay after a reload?** Many people reload the page when something fails. The browser keeps the id until the server gives a clear answer.

**Why use locks?** Two customers may both see one cake left and order it together. Without a lock, the cake is sold twice. With it, the second order waits, then sees that the cake is gone.

**Why lock the items as well as the time?** Two customers may choose different times on the same day. They still share that day's cakes.

**Why lock items in number order?** Suppose one order locks bread and waits for cake, while another locks cake and waits for bread. Both would be stuck. The same order every time prevents this.

**Why hold a place before payment?** Otherwise a customer could pay, then learn that the place is gone.

**Why does a hold need no clean-up?** Each hold has an end time. After it, the hold stops counting.

**Why save the price in the order?** Prices change. Old orders must keep the price the customer agreed to.

## Payment

| | Online demo | With a Stripe test key |
|---|---|---|
| Payment | **Pretend.** The order is marked as paid at once. | Stripe's test payment page |
| Hold | Not needed | About 36 minutes |
| Confirmed by | The server | A message from Stripe, or a check when the customer returns |
| Customer cancels | Not needed | The place and items are free at once |

Stripe's payment page closes after 31 minutes. The hold lasts 5 minutes longer, so a last-second payment does not lose its place.

The server does not start with a real Stripe key, so it can never take real money.

## Christmas offers

| Items | Discount |
|---|---|
| Bûche de Noël | 12% |
| Other cakes | 8% |
| Pastries | 10% |

- Offers run from 1 to 31 December 2026.
- The date of the order counts, not the pickup day.
- Each item gets one offer at most.
- Prices are rounded to the nearest rupee.
- The website shows the offer, but the server sets the price.

## Keeping the demo safe

- Each visitor gets a new guest account. No real details are needed.
- Visitors see only their own orders.
- The demo manager can look, but cannot change anything.
- No emails are sent. The message is shown on the screen.
- The number of sign-ins and orders from one internet address is limited.
- All data is rebuilt every night, at about midnight in Mauritius.

## What was tested

| Test | Result |
|---|---|
| 10 customers, 4 places, same moment | 4 accepted |
| 6 customers, 4 cakes, same moment | 4 accepted |
| Same order sent 8 times at once | Saved once |
| Connection dropped, then tried again | Saved once |
| Too many of an item | Refused |
| Too little notice | Refused |
| Offer prices in an order | Correct |

`npm test` runs 12 tests of the basket, offers and times. The tests in the table need a running server and are not in this project.

## Where the code is

| File | What it does |
|---|---|
| `src/lib/orders.js` | Locks, checks and saves orders |
| `src/lib/cart.js` | Checks the basket and what is left |
| `src/lib/promotions.js` | Christmas offers and prices |
| `src/lib/payments.js` | Stripe and pretend payments |
| `src/lib/time.js` | Mauritius time |
| `src/lib/auth.js` | Demo sign-ins |
| `src/lib/admin.js` | The manager's page |
| `src/lib/seed.js` | Menu, opening hours and sample orders |
| `src/lib/reset.js` | The nightly reset |
| `src/app.js` | All the server's web addresses |
| `db/schema.sql` | Database tables |

## How to change it

**Change a price, daily limit or notice:** edit `PRODUCTS` in `src/lib/seed.js`.

**Change opening hours or places:** edit `OPENING` in `src/lib/seed.js`.

**Add an item:** add it to `PRODUCTS`. Then add its picture and its French text (`src/i18n/catalog.js`) to the website.

Changes in `seed.js` appear after the next reset. To reset your own computer now, run `npm run db:reset`. **This deletes all its data.**

**Change an offer:** edit `src/lib/promotions.js`.

## Known limits

- If the connection drops, then the customer clears the browser's data or signs in as a new guest, trying again can create a second order.
- Anyone can open the manager's page. A real bakery needs staff logins.
- The manager cannot mark an order as ready or collected.
- Online payment is pretend.
- The Christmas offers are for 2026 only.
- If Stripe tells the server about a payment after the hold ends, the place may already be taken.

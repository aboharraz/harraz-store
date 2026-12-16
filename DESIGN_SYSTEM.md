# HARRAZ STORE — Design System

`src/styles/tokens.css` is the source of truth for colour, spacing,
typography, radius, shadow, and motion values. Components should use
those tokens instead of hard-coded visual values.

## Identity

- Dark, premium storefront presentation with restrained contrast and
  clear price hierarchy.
- Arabic-first interface with complete English support and correct
  RTL/LTR behaviour.
- Alexandria for Arabic text and Inter Tight for Latin text, numbers,
  and display headings.
- Lucide icons throughout the interface.
- Product imagery uses a consistent dark studio treatment. Product
  quality classification appears inside the product page only, never
  on catalogue cards or beside the price.

## Layout

- Mobile-first layouts with comfortable touch targets and no
  horizontal overflow.
- Centred catalogue card text and compact, consistent icon sizing.
- Floating bottom navigation on mobile and an auto-hiding header.
- Product pages keep price, availability, deposit, shipping, returns,
  and warranty information easy to scan before ordering.
- Checkout presents one clear sequence: customer details, delivery
  area, order summary, availability confirmation, then deposit
  instructions.

## Interaction

- Motion is limited to transform and opacity, with reduced-motion
  support.
- Interactive elements expose visible focus states and descriptive
  labels in both languages.
- Loading, empty, error, and success states are explicit; unavailable
  data is labelled rather than replaced with invented figures.
- Empty categories are not shown in storefront navigation or listings.

## Content rules

- Prices, discounts, ratings, reviews, stock, and sales figures must
  come from real store data.
- Wholesale prices remain hidden until a trader account is approved.
- Warranty wording is consistent everywhere: two years against
  manufacturing defects.
- Shipping and returns wording must match the published store
  policies and the server-calculated order summary.

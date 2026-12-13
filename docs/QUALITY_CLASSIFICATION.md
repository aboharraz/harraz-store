# Quality classification — two tiers only (Ahmed, 2026-12-13)

Customer-facing labels are exactly two:

- **HIGH — جودة عالية / High Quality**
- **MID — جودة متوسطة / Mid Quality**

No Original / OEM / High Copy / Economical / Unverified labels in the
customer UI (badge, filter, product page, `/quality` page, admin).

## Existing catalog assignment (2026-12-13)

HIGH only where the brand is an established manufacturer with a
verifiable identity in the product data: ANKER, Celebrat, oraimo,
JOYROOM, Kingston, REMAX, soundcore by Anker (36 of 604 published).
Everything else is MID (568), including lookalike/authenticity-
unverified labels (ANKAR, Apple, JBL-labelled, Samsung, spigen-on-box,
JEYROOM, mixed JOYROOM/Hi-CLASS, no-brand) and all former Economical
brands. This is a quality tier, not an originality claim. Staff can
reclassify any product in admin (Products → Quality).

## Future product intake rule (Ahmed)

Classify each new product High/Mid **exactly as Ahmed says at intake**.
If he did not say, **ASK him — never default or guess.** The admin
create-product form therefore requires an explicit High/Mid choice
(the database default MID is only a safety net, not an intake rule).

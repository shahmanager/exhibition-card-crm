# CardDesk — Project Brief

AI-native lead capture CRM for trade exhibitions. Booth staff photograph a visiting card
and speak one line about the conversation; the system extracts the contact, structures
the conversation, scores the lead, and files it into a CRM the owner can query in plain
English.

## Personas

**Ramesh — booth collector.** 20s–40s, works the stand. Comfortable with WhatsApp, not
with software. Standing, noisy hall, phone in one hand, visitor waiting in front of him.
He gets 60 seconds of training on the morning of the event. He will not read
instructions, will not fill forms, and will abandon anything that takes more than three
taps. He speaks Hindi/Marathi/Hinglish more fluently than he types English.
**Will not tolerate:** typing, waiting for a spinner, any screen he has to navigate back from.

**The owner — desk manager.** Runs the business, paid for the stand, wants to know by
9pm which leads are worth calling. Reads on a laptop. Judges the product in ten seconds
on how it looks. Wants to ask questions in English, not build filters.
**Will not tolerate:** a spreadsheet, a lead that was captured but lost, wrong data
presented confidently.

**The client (who buys this).** An SME owner who has watched staff collect 300 cards at
an exhibition and lose them in a drawer. The demo must make the drawer problem obviously
solved.

## Requirements

R1  One lead captured in under 15 seconds, one-handed, without typing.
R2  A capture is never lost — not by bad network, not by app crash, not by AI failure.
R3  Booth staff see one screen and cannot reach any other part of the app.
R4  All AI extraction is correctable in one tap by the manager.
R5  The manager can ask questions in plain English and get answers from real stored data.
R6  The interface must look like a premium product on first open. This is a sales asset.
R7  Runs on free-tier hosting for a single exhibition (~500 leads, ~10 staff).

## Constraints

C1  Exhibition-hall network is unreliable and often absent. Offline-first is mandatory.
C2  Indian visiting cards: +91 mobiles, `022-XXXXXXXX` landlines, Devanagari on some,
    GSTIN `27AAAAA0000A1Z5`, dense layouts, logos, multiple numbers per card.
C3  Voice input is Hindi / Marathi / Gujarati / English / mixed Hinglish.
C4  Build is executed by several independent AI coding agents working in parallel.
    Therefore: frozen contracts, exclusive file ownership, no shared-file edits.
C5  Zero infrastructure budget. Everything on free tiers.
C6  Model IDs change without notice (Gemini 2.5 was pulled mid-2026). Every model ID
    must be an environment variable.

## Out of scope for v1

Email/calendar integration · payment · Tally or Zoho sync · multi-org SaaS billing ·
analytics beyond the day report · native mobile apps · automated message sending.

## Outcome goals — how we know this worked

G1  Ten staff capture 300 leads across one exhibition day with zero lost captures.
G2  A collector who has never seen the app captures their first lead unaided in
    under 30 seconds of being handed the phone.
G3  The owner asks "who should I call first tomorrow" and gets a usable answer.
G4  The owner shows it to another business owner without being asked to.

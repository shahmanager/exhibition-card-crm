# BLOCKED — things a worker needs but may not touch

If you need a change in a file you do not own, DO NOT EDIT IT. Add an entry here and
carry on with the rest of your package. The integrator resolves these.

Format:

## WP<n> — <one-line summary>
- **File / contract:** what needs to change
- **Why:** what breaks without it
- **Proposed change:** be specific enough to apply without asking you
- **Workaround in place:** what you did meanwhile, or none

---

## WP5 — Add report navigation and review badge
- **File / contract:** `app/src/components/desk/Shell.tsx`
- **Why:** The new `/report/day` page needs a Desk Mode navigation link, and the Review item should show the live `needsReview` count.
- **Proposed change:** Add a `Day report` nav item linking to `/report/day`; fetch or pass the existing stats payload and render `needsReviewCount` as a small badge beside `Review`.
- **Workaround in place:** The routes are available directly at `/report/day` and `/review`; the review page displays the queue count while open.

---

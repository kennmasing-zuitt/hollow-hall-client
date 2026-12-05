# Photo looks (dev page)

Tickets: EBS-2. Status: Developer page; only in `npm run dev`, not in the build that `up` serves.

Routes: `/dev/photo-looks`

## Sub-features

- The three photo treatments side by side.

## How to get to it (user POV)

- Not linked. Dev server only.

## Driving it with verify-hh

```bash
Not reachable through `up` (it serves the production build). Use `npm run dev` and your browser.
```

## What proves it works

- Each photo shows the treatment named in DESIGN.md.

## Gotchas

- `flow tour` skips it on purpose.

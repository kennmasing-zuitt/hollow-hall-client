# Skybox enquiry form

Tickets: EBS-17, EBS-43. Status: Hollow Hall: working form on mock data. EBS TSD: UI stub, backend Post-MVP.

Routes: `/events/:id/enquire/:tierId`

## Sub-features

- Enquiry form and summary panel.

## How to get to it (user POV)

- Event VIP page: the Skybox block.

## Driving it with verify-hh

```bash
npm run verify -- signin --as customer
npm run verify -- shot /events/1/enquire/skybox --width 390,1440
```

## What proves it works

- h1 "ENQUIRE ABOUT A SKYBOX".

## Gotchas

- Signed-in only.

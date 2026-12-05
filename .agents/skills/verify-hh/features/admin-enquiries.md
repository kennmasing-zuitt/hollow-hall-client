# Admin: Skybox enquiry inbox

Tickets: EBS-18. Status: Post-MVP in the EBS TSD (FE-019). Built here on mock data.

Routes: `/admin/enquiries`, `/admin/enquiries/:ref`

## Sub-features

- Inbox list and details with replies.

## How to get to it (user POV)

- Admin sidebar: Enquiries.

## Driving it with verify-hh

```bash
npm run verify -- signin --as admin
npm run verify -- shot /admin/enquiries --width 390,1440
```

## What proves it works

- A ref from the list opens its details.

## Gotchas

- Enquiry refs are generated; read one from the list (`flow tour` does).

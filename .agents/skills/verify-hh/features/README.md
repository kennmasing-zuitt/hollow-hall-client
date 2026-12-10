# Hollow Hall feature map

One file per user-facing feature: what it is, how a user reaches it, how to drive it with `npm run verify`, and what proves it works. Agents read this before verifying a change. Keep it current: a PR that adds, moves or removes a route updates this table and the feature file (a test fails otherwise).

Status notes compare with the group Event Booking System TSD, where some of these features are Post-MVP or archived. They describe, they don't remove anything.

| Route                                                | Feature                                                         | Tickets                                                |
| ---------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| `/no-access`                                         | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/:pathMatch(.*)*`                                   | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/venues`                                            | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/artists`                                           | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/gift-cards`                                        | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/cart`                                              | [App shell, placeholders and error pages](app-shell.md)         | EBS-1, EBS-3, EBS-25, EBS-26, EBS-28, EBS-49           |
| `/`                                                  | [Home](home.md)                                                 | EBS-4, EBS-19, EBS-29                                  |
| `/events`                                            | [Events list and search](events-list.md)                        | EBS-5, EBS-30                                          |
| `/events/:id`                                        | [Event details and ticket tiers](event-detail.md)               | EBS-6, EBS-16, EBS-31, EBS-32, EBS-33                  |
| `/vip`                                               | [VIP experiences](vip.md)                                       | EBS-7, EBS-34, EBS-35, EBS-36, EBS-94                  |
| `/events/:id/vip`                                    | [VIP experiences](vip.md)                                       | EBS-7, EBS-34, EBS-35, EBS-36, EBS-94                  |
| `/events/:id/vip/tickets`                            | [VIP experiences](vip.md)                                       | EBS-7, EBS-34, EBS-35, EBS-36, EBS-94                  |
| `/sign-in`                                           | [Sign in and registration](sign-in.md)                          | EBS-3, EBS-8, EBS-37, EBS-104                          |
| `/forgot-password`                                   | [Password recovery](password-recovery.md)                       | EBS-104                                                |
| `/reset-password`                                    | [Password recovery](password-recovery.md)                       | EBS-104                                                |
| `/account`                                           | [Account and profile](account.md)                               | EBS-9, EBS-38                                          |
| `/account/profile`                                   | [Account and profile](account.md)                               | EBS-9, EBS-38, EBS-89                                  |
| `/account/security`                                  | [Account and profile](account.md)                               | EBS-9, EBS-38                                          |
| `/account/payment-methods`                           | [Account and profile](account.md)                               | EBS-9, EBS-38                                          |
| `/account/notifications`                             | [Account and profile](account.md)                               | EBS-9, EBS-38                                          |
| `/events/:id/checkout`                               | [Checkout: review, hold and payment](checkout.md)               | EBS-10, EBS-20, EBS-39, EBS-40, EBS-92, EBS-93         |
| `/events/:id/checkout/payment`                       | [Checkout: review, hold and payment](checkout.md)               | EBS-10, EBS-20, EBS-39, EBS-40, EBS-92, EBS-93         |
| `/bookings/:ref/confirmation`                        | [Booking confirmation](confirmation.md)                         | EBS-11, EBS-41                                         |
| `/my-bookings`                                       | [My bookings, booking details and cancellation](my-bookings.md) | EBS-12, EBS-13, EBS-22, EBS-42, EBS-96                 |
| `/bookings/:ref`                                     | [My bookings, booking details and cancellation](my-bookings.md) | EBS-12, EBS-13, EBS-22, EBS-42, EBS-96                 |
| `/events/:id/enquire/:tierId`                        | [Skybox enquiry form](skybox-enquiry.md)                        | EBS-17, EBS-43, EBS-95                                 |
| `/admin`                                             | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/events`                                      | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/events/new`                                  | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/events/:id/:step(details\|tickets\|publish)` | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/reports`                                     | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/settings`                                    | [Admin: events, editor and Pick of the week](admin-events.md)   | EBS-14, EBS-19, EBS-21, EBS-44, EBS-45, EBS-47, EBS-97 |
| `/admin/bookings`                                    | [Admin: bookings](admin-bookings.md)                            | EBS-15, EBS-46, EBS-98                                 |
| `/admin/bookings/:ref`                               | [Admin: bookings](admin-bookings.md)                            | EBS-15, EBS-46, EBS-98                                 |
| `/admin/enquiries`                                   | [Admin: Skybox enquiry inbox](admin-enquiries.md)               | EBS-18, EBS-99                                         |
| `/admin/enquiries/:ref`                              | [Admin: Skybox enquiry inbox](admin-enquiries.md)               | EBS-18, EBS-99                                         |
| `/admin/refunds`                                     | [Admin: refunds](admin-refunds.md)                              | EBS-23, EBS-100                                        |
| `/dev/photo-looks`                                   | [Photo looks (dev page)](photo-looks.md)                        | EBS-2                                                  |

`npm run verify -- flow tour` opens every route above as the right user (except the dev-only page) and flags wrong landings and error states.

Not a route: [Release evidence](release-evidence.md) (EBS-101) describes the regression flows (`real-journey`, `real-resilience`, `real-layout`, `real-release`) and `verify -- release`.

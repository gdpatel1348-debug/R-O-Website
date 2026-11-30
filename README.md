# VyaparDesk — RO Water Purifier Portal

A shared workspace for RO water purifier and spare-part purchases, sales, inventory, and recurring after-sales service. The product catalog includes RO + UV purifiers, membranes, filters, pumps, and a service kit. You can add variants through **Add product**.

[Quick Start: using the portal and syncing your phone](USER_GUIDE.md)

- **Purchase:** Records the date, product, unit price, and quantity. Log your existing/opening stock as a purchase before using Sell.
- **Sell:** Records one unit, its selling price, and the party’s name, phone, and address. Sales require a unit in stock. Stock is calculated from real transactions; purchase quantities add units and each sale deducts one. A product with one unit left or none appears in the bell and Inventory; restocking it above one clears the alert.
- **Service:** Every sale schedules a reminder for the named party three calendar months later, in India Standard Time. The reminder appears in the bell when due and remains there until **Mark serviced** is recorded. The next due date is three months from the completed service date. A date such as 31 January moves to the last day of April.
- **Upgrade:** Real records and their products are preserved. Previous demo-only electronics are replaced by marked RO sample transactions where applicable. Sample transactions never contribute to stock, send notifications, or create service schedules. The first real entry clears them.

## Run and deploy

1. Set `DATABASE_URL` to your deployment PostgreSQL database. Apply `src/db/schema.ts` there after setup (for example, `npx drizzle-kit push --dialect=postgresql --schema=./src/db/schema.ts --url="$DATABASE_URL"`). The included Drizzle JSON configuration targets the sandbox database.
2. **Before adding real customer data or exposing the workspace publicly**, set a strong, unique `PORTAL_PASSCODE` on the server and use HTTPS. This is one shared workspace, not a multi-account service.
3. Deploy the Next.js app. On the PC and phone, open the same deployed HTTPS link; **Open on mobile** or **Live sync** displays a QR code. Pages refresh roughly every ten seconds while visible and when returning to the tab. A private development preview may not be reachable from your phone.

## Phone and browser notifications

In-app alerts work automatically. To receive notifications with the portal closed, open the bell and choose **Enable on this device** on a supported Android or desktop browser. On iOS/iPadOS 16.4 or later, open the portal in Safari, tap **Share → Add to Home Screen**, and enable notifications in the installed portal. Allow notifications when prompted. Use **Turn off on this device** if you no longer want them. Push is opt-in per browser/device: party names can be visible on a lock screen, but phone numbers and addresses aren’t sent in push payloads.

A continuously running production Node server automatically checks for due alerts approximately every 45 seconds. For a host that sleeps or uses request-scoped/serverless Node, set `PUSH_WORKER_ENABLED=0`, configure a strong `NOTIFICATION_CRON_SECRET`, and schedule a GET or POST to `/api/notifications/dispatch` with `Authorization: Bearer <secret>` (e.g. once per minute). Browser delivery also depends on device permissions and internet access. VAPID keys are generated once and stored in the workspace database; optionally set `WEB_PUSH_SUBJECT` to the business HTTPS URL or a `mailto:` contact. Preserve the push settings table when migrating, otherwise devices must subscribe again.

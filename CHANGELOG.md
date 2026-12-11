# Changelog

## 1.1.0 — 2026-12-11

### What's new for users

- **Stay signed in.** The app remembers your login; you no longer sign in every time you open it.
- **Search products.** Find items by name, asset code, brand or location.
- **More reliable scanning.** The scan frame lines up with what you see on screen, one scan no longer opens duplicate screens, and look-alike QR codes from other generators are rejected.
- **Smoother product entry.** The asset code fills in automatically from the scanned QR, required fields are marked, and after saving you can view the product, scan another, or finish.
- **Works on every screen size.** Small phones, large phones, tablets and large system text are all supported; nothing is hidden behind the keyboard or cut off.
- **Better accessibility.** Screen-reader labels on all icon buttons and higher-contrast text.
- **Fewer permissions.** The app no longer requests microphone access on Android.

### Fixes

- QR code PDFs could be missing codes or include codes from an earlier batch.
- Editing a product could save placeholder text ("N/A", "Generic") as real data.
- Two products could be registered with the same asset code or QR code.
- Passwords with leading or trailing spaces were rejected.
- Long product details ran off the edge of the screen.
- Excel exports showed an unreadable "Created At" value.
- Staff were greeted as "Guest".
- Logging out failed silently on network errors.

### Security

- Firestore security rules are now kept in the repo (`firestore.rules`). Admin-only writes were already enforced on the server; the new rules add:
  - one product per QR code (the QR code is the product's document ID),
  - required fields and a server timestamp on new products,
  - QR codes and creation dates can't be changed after registration,
  - the issued-codes list (`generatedCodes`) is readable by admins only.

### Removed

- The unfinished Print Preview screen.

### Deployment notes (admins)

Order matters: the **current** live rules work with both 1.0.0 and 1.1.0, but the **new** rules block adding products from 1.0.0. Publish the new rules last.

1. Make sure every user has a role in Firestore `users/{uid}`: `role: "admin"` or `role: "staff"`. Users without a role can view products but see a "contact an administrator" message.
2. Ship 1.1.0 as a new store build (`eas build --platform all --profile production`). An over-the-air update is not enough: the Android permissions changed.
3. Once all admins are on 1.1.0, publish `firestore.rules` (Firebase console → Firestore → Rules → paste → Publish, or `firebase deploy --only firestore:rules`).
4. If anything is denied unexpectedly, restore the previous rules from the Rules tab's version history.

### For developers

- New `QrCodeService`; products are now stored with their QR code as the document ID, created in a transaction.
- Removed `ProductService.clearAll`.
- Added a Jest test suite (72 tests): `npm test`.
- `jest-expo` is pinned to 57.0.4 to match `react-native` 0.86.2; upgrade them together.
- Expo SDK 57 patch updates (`expo` ~57.0.14 and related packages).

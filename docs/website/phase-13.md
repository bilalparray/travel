# TukTuk Phase 13

## Database design and approval

The approved design reuses `MediaAsset`, `Gallery`, `GalleryItem`, `PublicationStatus`, `AgencySettings`, and `AuditLog`. Catalogue cards retain the existing catalogue visibility and featured-first rules. Homepage gallery edits use the existing ordering, alt-text, and copy-on-write workflow. Banner references count toward media usage.

The user approved one additive migration, `20261211000000_homepage_content`. It creates the following models. The initial migration remains byte-for-byte unchanged.

| Model | Fields |
| --- | --- |
| `HomepageSettings` | Singleton ID, hero visibility, ordered section settings, optional existing gallery, timestamps |
| `HomepageBanner` | Title, subtitle, existing media asset, optional paired CTA label and path, display order, publication status, timestamps |
| `HomepageVideo` | Unique canonical YouTube ID, vertical format flag, title, description, order, publication status, timestamps |
| `HomepageBenefit` | Title, description, predefined icon, order, publication status, timestamps |
| `HomepageFaq` | Question, answer, order, publication status, timestamps |

The migration inserts a technical settings row and extends the existing audit target constraint. Homepage text, imagery, and business claims are entered by administrators. The backend requires the fixed section types exactly once in a valid settings update. Equal item positions sort by record ID for deterministic output. The public payload is bounded to eight banners, twelve videos, twelve benefits, twenty-four FAQs, and the existing gallery limit.

## Administrator workflow

The OWNER-only Website Content group provides Homepage Settings, Hero Banners, Travel Videos, Homepage Gallery, Agency Benefits, and FAQs. Content editors support draft, published, withdrawn, and archived states. Draft is also the withdrawal state, and archived entries are read-only. Set an item's numeric display order to move it in its list. Homepage settings support heading, visibility and up/down ordering for the fixed below-hero sections. The hero remains first and its published banners can be disabled independently. When unavailable, it shows the established hero fallback.

Banner editors preview selected media and text. Eligible CTA paths include the four catalogue listings, their published detail pages, and Contact. The backend checks detail publication dependencies at publish time and suppresses the CTA if its destination later becomes unavailable.

Video editors accept HTTPS watch, short, embed, and youtu.be URLs. The backend stores the canonical identifier, recognizes Shorts, and rejects duplicate identifiers across URL formats. Owners can choose the display format and request a privacy-enhanced in-admin player preview. Video titles and descriptions are entered manually. The homepage gallery reuses the media picker, uploader, gallery reordering, and alt-text editor. Removing an association preserves the underlying media.

## APIs and authorization

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/public/home` | Existing catalogue lists plus eligible published homepage content |
| GET, PATCH | `/api/v1/admin/website/settings` | Read and update the singleton settings |
| PATCH | `/api/v1/admin/website/gallery` | Save ordered homepage gallery associations |
| GET | `/api/v1/admin/website/content/:kind` | Paginated banners, videos, benefits or FAQs |
| POST | `/api/v1/admin/website/content` | Create a homepage record |
| PATCH | `/api/v1/admin/website/content/:id` | Edit, publish, withdraw or archive a record |

Private routes verify live sessions, enforce OWNER access and CSRF protection, and return no-store responses. Updates use the current timestamp for stale-write protection. Mutations and audit entries share a transaction. Public projections expose approved content fields and display images, with drafts, archived records, staff details, and provider file identifiers excluded.

## Public homepage

Published content appears in Angular SSR HTML. The hero renders one optimized image at a time with previous, next, indicator and arrow-key controls. Slides advance only on request. Video cards include titles, descriptions where present, lazy thumbnails with a fallback, and external Watch on YouTube links. The privacy-enhanced player loads after activation and uses the selected landscape or vertical layout.

The gallery uses responsive ImageKit delivery and a native modal with arrow-key and Escape support. Benefits use predefined icons. FAQ answers render as text with native accordion controls. Empty managed sections stay hidden. The website retains the catalogue finder, service links, agency visual identity, and fallback hero.

## Direct contact

The public layout shows a fixed desktop contact group and a safe-area-aware mobile bottom bar. It uses the public Agency Settings phone and WhatsApp values and independently hides invalid or missing channels. Phone links use `tel:`; WhatsApp links use `wa.me` with normalized international digits and an encoded message. The mobile bar clears the open menu, native gallery dialogs appear above it, and the layout reserves end-of-page space and scroll padding.

WhatsApp copy uses the real package, hotel, vehicle or destination name on detail pages. The generic trip-planning message applies elsewhere. A booking reference appears only after a successful status check or on the booking receipt. The action uses only that reference. The page context is released on navigation.

## Files

- Database and backend changes are in `apps/api/prisma/schema.prisma`, the additive migration, `apps/api/src/modules/homepage/`, and the API, public catalogue, media and gallery wiring.
- Shared models and URL validation are in `libs/shared/src/models/homepage-content.ts`, the public homepage model, and the shared barrel.
- Admin pages are in `apps/admin/src/app/features/website/`, with owner navigation in the app and sidebar routes.
- Public components are in `apps/website/src/app/features/home/pages/` and `shared/youtube-player.ts`. The contact utility, context directive, layout, header, footer, catalogue and booking templates apply site-wide contact behavior.
- Tests are in `apps/api/tests/homepage.postgres.test.mjs`, the public homepage regression suite, `apps/admin/tests/website-content.browser.mjs`, and the website browser and contact-link suites.

## Live Neon development verification

The verified development endpoint received only the approved Phase 13 migration. The live test reused an existing ImageKit asset, published a banner, landscape video, Short, benefit and FAQ, attached a gallery, verified section ordering and visibility, checked public DTOs and SSR output, and verified Call and WhatsApp URLs and owner audit entries.

Original homepage settings and agency contact values were restored, the temporary gallery association was removed, and the test session was revoked. The following synthetic development records remain in draft status. Audit entries remain for the operations and restoration.

| Record | ID |
| --- | --- |
| Banner | `405fe49e-80c1-4107-8cb4-d68302810662` |
| Landscape video | `04d62180-938a-4830-a3b7-917f93034fa5` |
| Short | `ee97df85-5470-4771-821d-85d54ac59bb1` |
| Benefit | `eed4f31c-dc5c-44c5-8400-7cae146d8c29` |
| FAQ | `30958d38-99df-4a15-b835-c2f8f32f8d34` |

The smoke test checked link generation without opening calls or messages. Production resources were outside the verification scope.

## Verification results

| Check | Result |
| --- | --- |
| Workspace tests | 50 passed across the API (36), admin (12) and website (2). |
| Disposable PostgreSQL | 33 passed, including five grouped homepage integration cases, seven public catalogue cases and 21 booking, tracking and agency regression cases. Coverage includes publication and ordering, duplicate videos, gallery copy-on-write, stale updates, access control and CSRF. |
| Lint and TypeScript | Workspace lint passed. API and shared TypeScript compilation and the standalone admin and website TypeScript checks passed. |
| Production builds | API, admin and SSR website passed. The website initial bundle measured 344.60 kB (96.45 kB estimated transfer). Admin measured 425.13 kB (119.09 kB estimated transfer). Both are within the 500 kB initial warning budget. |
| Public browser | Headless Edge exercised the homepage at 360, 768, 1024 and 1440 px, including keyboard slide controls, gallery preview, click-to-load video, FAQs and responsive contact actions. Checks covered SSR content, hydration, contextual links and mobile tracking submission clearance. |
| Administrator browser | Headless Edge exercised all six Website Content routes across the four widths and checked the light and dark themes. |

### Screenshots

- [Mobile homepage](screenshots/phase-13/homepage-360.png) and [desktop homepage](screenshots/phase-13/homepage-1440.png)
- [Travel video at tablet width](screenshots/phase-13/homepage-video-768.png)
- [Mobile admin video management](screenshots/phase-13/admin-videos-360.png) and [desktop admin homepage settings in dark mode](screenshots/phase-13/admin-homepage-dark-1440.png)

The hero stays first so the primary heading and fallback remain predictable. Administrators control the sequence of the sections below it. Browser verification used a fixture player to check loading, controls, fallback links and privacy-enhanced embed URLs. Playback restrictions imposed by individual YouTube publishers remain outside automated coverage.


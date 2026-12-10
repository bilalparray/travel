# ImageKit and media management

## ImageKit setup

Create an ImageKit account with a public delivery endpoint for catalogue images. Create a private API key with Media Library read/write access for the API process. Use distinct development and production accounts or restricted keys where available. Configure the API process through its environment or secret store. The Angular apps use delivery URLs returned by the API.

- `IMAGEKIT_PRIVATE_KEY` is the server-side API credential.
- `IMAGEKIT_URL_ENDPOINT` is the HTTPS delivery endpoint, such as `https://ik.imagekit.io/<account>`, or the root of a configured custom delivery domain.
- `IMAGEKIT_FOLDER` defaults to `/tuktuk/development` in development and `/tuktuk/production` in production. A subfolder of the matching prefix is allowed. Set the production value explicitly when copying the development example.
- `MEDIA_MAX_FILE_SIZE_MB` defaults to 5 MiB and can be lowered to 1 MiB.
- `MEDIA_MAX_BATCH_SIZE` defaults to 10 selected files and can be lowered to 1.

Missing credentials disable uploads with HTTP 503. Existing library and gallery reads and database-only metadata edits remain available. ImageKit was integrated through its maintained REST APIs and server-side Node fetch. See [ImageKit API overview](https://imagekit.io/docs/api-overview) and [API key permissions](https://imagekit.io/docs/api-keys).

## Upload and delivery

The Express API checks the administrator session, origin, CSRF header and OWNER role before reading multipart data. Each request requires a bounded Content-Length and one `image` file part. The server admits two uploads per process, and the Angular uploader schedules up to two requests per batch. JPEG, PNG and WebP signatures must match the decoder. Sharp validates and re-encodes the image, applies orientation and drops metadata such as EXIF GPS. The server rejects animated, corrupt and oversized files and limits decoded input to 16 million pixels and 8192 pixels per edge.

Provider filenames are generated from random UUIDs and a validated format extension. Original names are used only for the local browser preview. This avoids path traversal and accidental disclosure in the CDN URL. Uploads use the configured folder and disable overwrites. Public catalogue assets should contain only imagery suitable for public delivery.

Server-generated CDN URLs use the verified provider path under the configured endpoint and folder. The shared URL helper sets ImageKit width, quality 80, automatic format and a no-upscale resize strategy. Presets use 320 px for thumbnails, 640 px for gallery images, 800 px for future catalogue cards and 1920 px for future heroes. Existing admin previews load lazily. Future above-the-fold hero images can use eager loading. See [ImageKit transformations](https://imagekit.io/docs/image-transformation) and [resize strategies](https://imagekit.io/docs/image-resize-and-crop).

## API and schema

All routes require an active session. OWNER, MANAGER and AGENT can read. Only OWNER can mutate. Mutations use the same origin and CSRF requirements as Phase 5.

- `GET /api/v1/admin/media` returns `{ items, page, pageSize, total, totalPages }`. It defaults to page 1 and 20 records, allows at most 100 records per page, and uses the asset UUID as a secondary sort. Optional parameters are `search`, `usage=used|unused`, `sortBy=createdAt|updatedAt|mimeType` and `sortDirection=asc|desc`. Search matches a literal substring of the stored URL or default alt text. Usage includes gallery membership and the agency logo.
- `GET /api/v1/admin/media/limits` returns `maxFileBytes` and `maxBatchSize`.
- `GET /api/v1/admin/media/:id` returns the media UUID, URL, MIME type, nullable dimensions, nullable default alt text, usage flag and timestamps. The ImageKit file ID is stored server-side.
- `POST /api/v1/admin/media/upload` accepts one multipart field called `image`. Success returns media details with HTTP 201 and a Location header.
- `PATCH /api/v1/admin/media/:id` accepts `{ defaultAltText }` up to 500 characters. Null and blank clear the value. It returns updated media details.
- `GET /api/v1/admin/destinations/:id/gallery` returns null or the gallery UUID, name, revision timestamp and ordered items. An item returns its UUID, media asset UUID, position, alt text override and media details.
- Destination creation and editing accept an optional `gallery` object containing `expected` and `items`. Use a null `expected` when there is no attached gallery. Otherwise pass its `{ id, updatedAt }` revision. Each item contains `mediaAssetId` and `altTextOverride`, which can be null or up to 500 characters. The array has at most 100 unique images. An empty array detaches the gallery. Omitting the object preserves the association.

MediaAsset maps the ImageKit file ID and verified URL plus decoded MIME type, dimensions, default alt text and timestamps. The schema has no original-name or byte-size fields. Gallery stores name and timestamps. GalleryItem stores the foreign keys, unique membership, position and alt text override. The first position acts as the cover.

Destination gallery updates use the destination transaction. A destination can build a gallery from existing media or newly uploaded images. Edits to a shared gallery create a copy for that destination. Edits to a solely attached gallery replace its membership atomically, with new item UUIDs and contiguous ordering. Detaching deletes the gallery only when the destination was its sole owner across all catalogue relations. Underlying media remain available. The destination can publish with an empty gallery. Gallery and destination writes retain the existing slug and publication rules. Media and gallery mutations write metadata-only audit events in the same transaction as their database changes.

## Recovery and permanent removal

ImageKit calls run outside database transactions. Upload has a 12-second provider request timeout and runs once. Known rejections and errors with confirmed compensation can be retried by the operator. Ambiguous provider outcomes or database commits are flagged for reconciliation. Metadata and compensating delete have at most one retry for transient failures, and a provider 404 during compensation counts as already absent.

When a database write definitively fails before commit, the API checks for the provider file ID in PostgreSQL before compensating. Ambiguous commits, unexpected provider paths and failed compensation produce a safe diagnostic with the generated filename and, when available, provider ID. Never infer that an upload failed from a browser timeout alone.

For reconciliation, match the logged generated filename in the correct ImageKit folder. Compare its provider ID and URL with PostgreSQL. If a metadata row exists, preserve the provider file and inspect the transaction, audit record and references. For confirmed orphans, suspend writes to the target environment while verifying the upload has settled, then remove only the matching unreferenced provider file. Use ImageKit URL cache purge when immediate removal from the CDN is required and check completion for affected delivery URLs. See [ImageKit CDN caching and purging](https://imagekit.io/docs/cdn-caching-and-purging).

Permanent catalogue asset deletion is deferred. The approved schema can restrict deletion of referenced metadata with foreign keys, but it has no durable deletion or recovery state to coordinate provider deletion, database failures, and future attachments. No media DELETE endpoint or library Delete action is exposed. Gallery removal is available and uses confirmation for removing the whole association.

## Deployment and operations

Keep ImageKit credentials, endpoint, folder and Neon connection strings scoped to the same deployment environment. On Hostinger, configure the proxy and Node request body limits to allow 5 MiB plus multipart overhead, and accommodate a bounded provider call after upload. Budget memory for two decoded images and buffers per process, including native Sharp/libvips memory. Horizontally scaled deployments have two upload slots per process. Use ingress quotas or shared admission control if a fleet-wide cap is required. Monitor ImageKit storage, delivery bandwidth and transformation usage in the account dashboard. Review repeated 429s, upload failures and reconciliation logs.

## Regression verification

The existing destination endpoints retain the serializable dependency check. The local PostgreSQL tests cover the archive/publish race when both sides participate in serializable transactions and the publisher checks destination readiness. Future package and hotel publication must keep that readiness read and publication write in the same serializable transaction. The approved constraints alone do not enforce that cross-table policy for direct SQL writers.

Run `npm test` for workspace tests and the admin browser harness from [Phase 4](phase-4.md) for browser coverage. Run `apps/api/tests/migration-constraints.test.mjs` against a fresh disposable local `tuktuk_test_*` database for the migration and concurrency checks.

The live development run verified provider metadata, original and 320 px delivery, library search, and attachment and detachment on the Phase 5 archived smoke destination. The test session was revoked. The destination remains archived with no gallery. One unused media record and its matching development file remain because permanent deletion is deferred.

- Media UUID `343a23d1-341e-456b-a456-4d39a4d5f44e`
- ImageKit file ID `6b1a38faead997d09a488567`
- ImageKit folder path `/tuktuk/development/0f9f141f-472d-4ed2-a872-83047c922a2d.png`

# WISE Room Request Portal

A lightweight room-request intake and coordination portal for WISE U of T. Requesters receive capacity-based room suggestions from a bundled JSON catalogue, can submit a manual room option when the catalogue does not fit, and coordinators triage requests and manage room photos and suitability tags from a protected dashboard.

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the deployment values.
3. Create a Supabase project, then run `supabase db push` to apply the migrations.
4. Run `npm run dev` and open `http://localhost:3000`.

The dashboard passcode is compared to a SHA-256 hash. Generate the value for `ADMIN_DASHBOARD_PASSWORD_HASH` with:

```sh
read -s -p "Choose dashboard passcode: " PASSCODE; echo
printf '%s' "$PASSCODE" | shasum -a 256 | awk '{print $1}'
unset PASSCODE
```

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: application database access for submitted requests, room metadata, and photo storage.
- `SLACK_WEBHOOK_URL`: optional private WISE Slack-channel alert webhook.
- `ADMIN_DASHBOARD_PASSWORD_HASH`, `SESSION_SECRET`: shared-passcode dashboard protection.

## Catalogue maintenance

The room catalogue lives in `src/data/sop-rooms.json`. It is generated from `SOP Accessible Rooms - August 2024.pdf`; it contains every extracted SOP room plus the specified EngSoc Myhal rooms, `GB202`, and the UTSU Student Commons fifth-floor lounge. To regenerate it from an updated PDF, install `pypdf` and run:

```sh
python3 scripts/extract_sop_rooms.py /path/to/updated-room-list.pdf src/data/sop-rooms.json
```

The core catalogue is not stored in Supabase, so adding rooms or changing capacities remains a code/data change. Photos and suitability tags are editable under **Room photos & tags** in the protected dashboard and appear in the public room picker without a redeploy. Uploaded files are stored in the public `room-photos` Supabase Storage bucket; only authenticated dashboard requests can create, edit, or remove their records.

If upgrading an existing database from the earlier room-table version, apply both July 2026 migrations together. The first converts existing room photos and tag assignments to room codes before removing the duplicate room table, and the second creates any missing metadata tables and storage configuration.

## Important launch checks

- Confirm that WISE is permitted to display University-hosted images before enabling those source links in production. The app does not copy or proxy those files.
- Use descriptive alt text for every dashboard-managed photo. Uploads are limited to JPEG, PNG, or WebP files under 10 MB.
- Requesters may submit rooms not in the dropdown, but those entries remain request-only until the JSON catalogue is updated.
- Requests under seven days and UTSU-restricted time windows are still accepted, but are stored, alerted, and displayed as urgent.
- If WISE needs retention cleanup, export or anonymize old requester names from Supabase as an explicit admin task.

## Verification

```sh
npm run typecheck
npm test
npm run lint
npm run build
```

# Localens site files

Upload `localens-config.json` to:

`https://orrnobmahmudseo.com/localens-config.json`

Serve it as `application/json`, publicly, with no login. The Localens extension fetches it at
most every six hours and uses it to override field positions in Google Maps data.

The file is data only:

```json
{
  "schema": 1,
  "updated": "YYYY-MM-DD",
  "note": "Free text.",
  "minVersion": "1.0.1",
  "maxVersion": "1.0.28",
  "fields": {}
}
```

- `schema` must be `1`.
- `minVersion` / `maxVersion` are optional gates.
- `fields` is the override map. An empty object means “use the positions built into the
  extension”.
- There is no user or business data in the request; it is a plain GET.

Edit `localens-config.json`, upload it, and keep the `updated` date current. Do not put secrets in
this file: it is public.

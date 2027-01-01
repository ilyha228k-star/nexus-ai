# SIRENA Geo Explainer: local data-only map pilot

An authored regional geographic route renderer, not a claim that any AI generated the example. It uses ordinary existing SIRENA Canvas path, line, text, circle and rig layers, existing render validation, and no third-party runtime library, tile service, model, API key or billing. No changes to production or ordinary chat startup. The isolated user-facing integration loads the map script and dataset only when Geo Explainer is selected with 5 seconds and an explicit route prefix. Dataset files are fetched only by the explicit geo helper; 50m shoreline is optional and cached separately.

## Data provenance and scope
Natural Earth public-domain vector data [terms](https://www.naturalearthdata.com/about/terms-of-use/) and [official fixed repository release v5.1.2](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson). Dataset edition and resolution are pinned. The release contains layer-specific versions; the 110m admin-0 page lists v5.1.1, 110m populated places v5.1.2, 50m land v4.0.0. Source hashes verify the exact GitHub release bytes, not mutable master.

| Source file | SHA-256 |
|---|---|
| ne_110m_land.geojson | 9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9 |
| ne_110m_admin_0_countries.geojson | 6866c877d39cba9c357620878839b336d569f8c662d3cfab4cb1dbe2d39c977f |
| ne_110m_populated_places.geojson | a86028b083182b68c7620fc6e1a8a47ee547cb9cd2fb62ccbb78bea786440899 |
| ne_50m_land.geojson | e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b |

Reproduction: fetch each exact https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ file above, then run `python scripts/build-sirena-geo-data.py INPUT_DIR assets/geo/natural-earth-110m-v5.1.2.json assets/geo/natural-earth-50m-land-v5.1.2.json`. The build script validates all raw SHA-256 values, removes all nonessential metadata, preserves polygon rings and source city identity, rounds coordinates to 4 decimal places, uses GeoJSON geometry coordinates (not separate location columns). Output:
- 326,133 bytes 110m base (127 land polygons, 177 admin-area features by ADM0_A3, 243 cities by stable source WIKIDATAID), SHA-256 49b76d72f6226754aff54923f5eb13a1dc58e8293d205d7b40de3d6f154dd7d8.
- 1,145,949 bytes optional 50m physical land (1421 polygons), SHA-256 a3be1118ab2d7df1987c1490de5c05f0f511070187e2e32b0531cae1f7ac7458. No new app bundle weight; load only on explicit detail request.

Natural Earth [110m countries](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/), [boundary policy](https://www.naturalearthdata.com/about/disputed-boundaries-policy/), [50m land](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/), [110m physical land](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/), [110m populated places](https://www.naturalearthdata.com/downloads/%C2%AD110m-cultural-vectors/110m-populated-places/). The generalized country polygons show de facto control rather than de jure legal claims. All geopolitical outlines OFF by default: physical shoreline only. Explicit highlights limited to two endpoint admin areas, with visible "de facto" footer; no detailed disputed boundaries or legal assertions. 50m shoreline detail is incompatible with 110m political highlights to avoid inconsistent overlays. No area/population/current political claims. No population columns are used. Neither layer is suitable for navigation or legal borders. Source attribution visible in each authored frame.

## Schema hook
The isolated user-facing flow actively loads `js/sirena-geo-map.js` only after the user selects **Geo Explainer**, chooses **5 seconds**, and types an explicit request:
- `Маршрут: Кишинёв → Париж`
- `Route: London → Paris`

The exact arrow is required. City spelling must match a source RU or EN name (case-independent, Unicode NFC; no fuzzy matching or inflections). Unknown/ambiguous names and malformed syntax are explicit local errors, not reasons to call AI or substitute cities. The prefix chooses the caption language. Other Geo prompts, other styles, and durations remain on the normal planner. Visual attachments conflict with this exact local mode, so the user is asked to remove them or write an ordinary AI prompt rather than ignore them. Existing optional supplied narration mux is retained; labels are map labels rather than transcript. The UI suggests the syntax without altering the user's idea, settings, style or automatically submitting.

The job calls `prepareSirenaGeoRouteFromPrompt` and the normal local `video_render` bridge, artifact and status both say "Карта из локальных геоданных". No provider, AI critic or paid API request. Long regional paths use 110m geometry; on short routes <=500km the optional 50m shoreline is attempted and explicitly falls back to the source-labeled base outline if its geometry is too complex or unavailable. Cancellation prevents further scene/render work; an already started same-origin static dataset fetch may finish into the immutable cache. Stage-based projection margins and centered marker-label fallback keep the Chişinău–Paris horizontal route legible on portrait mobile.

For lower-level integration by an explicit source ID, the builder is also available:

```js
const spec = {version:1, duration:5, locale:"ru",
  from:"Q84", to:"Q90", detail:true, highlights:[]};
const {renderArgs,metadata} = await prepareSirenaGeoRoute(spec,{
  width:720,height:1280,fps:24,filename:"sirena_geo_route.mp4"
});
const result = await runSirenaVideoRender(renderArgs,onProgress,abortSignal);
```

Functions: `loadSirenaGeoData({detail})` (same-origin local static data, caches, fails closed), `buildSirenaGeoRouteScene(data,spec,{width,height})` (pure data and ordinary scene), `prepareSirenaGeoRoute(spec,args)` (async validated integration). No new layer types or Worker changes. A failed map request should show a clear unsupported-data message or ask for a supported city choice; never silently use AI-fabricated polygons.

The local equirectangular projection corrects horizontal scale using center latitude. Great-circle interpolation uses 13 points on a sphere (R=6371 km); distance visibly says straight-line/Great circle, not road or flight path. Camera zoom .85 to 1.26 and explicit safe bounds; geographic graticule lines derived from degree coordinates. Exact source outlines are clipped to bounded viewport, simplified at <=0.35px tolerance then rounded to 0.01px for existing path budget. No external font or imagery.

Supported: regional routes up to 5000km, distinct known source cities, 3-5s, RU/EN, checked portrait 540x960 and 720x1280, square 720x720, landscape 960x540. Reject unknown city, altered schema/coordinates, polar >70°/date-line-crossing/large projection, long text/camera overflow, oversized geometry. This is not a global globe, complete gazetteer, real transport routing or historical/political explanation; those require other verified sources and projections. No automatic model integrations or replacement for other Geo topics.

## QA / actual sample
Run `node --test tests/geo-style.unit.cjs`. 10 deterministic checks include exact source counts/ring bounds/city locations, distance and projected direction, regular SIRENA schema validation across four formats with both detail options, visible de facto labeling, unknown/malicious fields rejected, authoritative route animation keyframe position, invalid data rejection and lazy loader, strict user syntax/name resolution, ambiguity rejection, and separate Chişinău–Paris route at mobile, desktop and Full HD dimensions. Two Playwright tests drive the actual Animations style selection, duration and user input through the real local map compiler and Canvas drawing, with MP4 encoding/verification mocked only at the codec boundary. They assert 2 distinct routes, real differing pixels in each, lazy 110m/50m downloads, zero model requests, unknown-city failure, and normal planner path for an ordinary Geo request. No new manual MP4 produced for the integration; the original standalone decoded sample establishes previous shared renderer output, not end-to-end production codec verification.

Authored example: London Q84 at lon -0.1187, lat 51.5019 and Paris Q90 at lon 2.3530, lat 48.8581; computed 342.589km (display ≈343km). 1:50m physical shore; original design uses subdued teal, fixed typography, graticule, glowing geographic markers and route progression. Browser Canvas outputs actual 120 frames at 720×1280/24fps. Render with `CHROMIUM_PATH=/path/to/chromium SIRENA_GEO_OUTPUT=/tmp/geo node examples/geo-style/render_example.cjs` (requires local playwright); all external requests blocked in example. Encode `ffmpeg -framerate 24 -i /tmp/geo/frame%03d.png -c:v libx264 -pix_fmt yuv420p -an -movflags +faststart /tmp/geo/GeoLondonParis.mp4`. Native FFmpeg decodes successfully. Silent MP4 is an authored demonstration of actual existing layer renderer, not generated by SIRENA provider; no music. No deployment.

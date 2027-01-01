# SIRENA experimental abstract sculpture family
This is optional bounded data-only procedural 3D, not prompt-to-video magic and not a pre-rendered template clip. The model chooses semantic geometry, materials and motion. No user/model source code, shaders, external URLs or arbitrary meshes.

Only explicit text-only abstract/geometric/satisfying sculpture ideas in **3D Render Animation** may use the family. Product, character, story, landscape, mechanism, liquid etc. remain ordinary planner paths; attachments/reference context does not trigger compact mode. If unsupported, model can return unsupported:true; normal retry is unflagged and ordinary planner remains available. Multi-shot eligible plans can optionally select the family with normal planner instructions; compactVideoPlan is only first attempt for one text-only scene. The API/worker serializer flag is handled separately.

Allowed JSON object:
- type sculpture, form orbit (concentric flowing bands), stack (separated vertical layered bands), helix (separate spatial spirals)
- count 2–4, lobes 2–5, width .25–1, wave/twist 0–1; form changes geometry, numeric parameters change actual shape.
- palette 1–4 exact hex colors, materials 1–4 from ceramic/enamel/metal/matte; trim boolean, core pearl/none (pearl only orbit), pedestal disc/none.
- motion counter/spin/pulse (cyclic gentle angular oscillation), cycles integer 1–2, phase 0–1, view threeQuarter/front/top. Complete integer cycles repeat exact endpoint; camera moves deterministically.
- One sculpture is a coherent authored part assembly, not a fixed handmade movie. No other 3D objects alongside this family; unsupported or complex subject should use normal scene plan. Optional scene caption allowed. Background hex; studio profile and camera defaults derived from family. If explicit validated camera supplied, existing framing gate checks it. No weather, terrain or custom lights in this family.

Example descriptor intentionally not a universal default:
{"scenes":[{"background":"#22233e","objects":[{"type":"sculpture","form":"stack","count":4,"lobes":4,"width":0.64,"wave":0.43,"twist":0.88,"palette":["#b7a3dc","#f4dfcb","#675d91"],"materials":["enamel","ceramic","metal"],"trim":false,"pedestal":"none","motion":"pulse","cycles":2,"view":"front"}]}]}

Renderer uses existing optional StudioKit PMREM + one shadow, analytic closed/open sweep, smooth elliptical normals and bounded trim tubes. All components are inside radial shells or vertical slabs; layout validates positive gap before allocation. Camera fits finite envelope in narrow aspect; preflight samples actual vertices. Each family is deterministic and frame-time based. If the device cannot allocate the procedural reflection environment, the optional sculpture family fails visibly rather than silently producing black reflective surfaces. No new third-party dependency. Existing 2D, primitive/actor/mechanism and product scenes are unchanged.
Actual tests compile three distinct mock model responses, check 96 parameter extreme combinations, exact material palettes, loop/seek, mesh bounds, actual 3-frame outputs and resource disposal. The compact request uses a mock response; real provider generation, artistic suitability for arbitrary user text, final encoding and mobile performance remain unverified. User-facing status truthfully labels procedural draft and absence of visual-model review.

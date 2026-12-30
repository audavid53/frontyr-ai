# Frontyr.ai

**Visualize your prompt. Direct it before you hit generate.**

Frontyr turns an idea into a fully directed plan for AI video, the way a film is prepared: a visual script, a cast with block-out bodies, 3D sets, a timeline with camera keys, and render-ready prompts cut into 10/15/30-second chunks. Every on-screen decision is stored as data and written out as natural language, so a video model receives a prompt that already knows every action, line, sound and camera move.

Mobile-first (designed at 390 px), installable as a web app, Next.js 16 + React 19 + Tailwind 4 + TypeScript, shadcn project structure.

## The four stages

A green rail on the left (collapsed: vertical labels with a notch on the active stage; tap the top button for the full panel with progress and credits) moves between stages. **Direct** and **Video** open as full-screen editors; closing one returns to the rail. Editors share one CapCut-style pattern: the preview is fixed at half the screen, and the bottom toolbar of thick filled icons changes with what's selected, with panels sliding up over the tracks (never over the preview).

| Stage | What you do | Where in code |
|---|---|---|
| **1 · Story** | Story setup and outline, then one story beat at a time with ◀ ▶ (or swipe). Action lines (with a clapper icon) and dialogue in a curved bracket of the speaker's colour: the name, the action in parentheses, then the line with a speech icon. No timestamps on the page; timing lives in the data. | `components/studio/phases/script-phase.tsx` |
| **2 · World**, Style & characters | Style card plus a character carousel. Every card has an **Image ⇄ 3D** pill. Sheets: attach a reference; **Generate** / **From image** open the prompt with the image models on WaveSpeed (Seedream 5.5, Nano Banana 2.1, GPT Image 2; all can redraw from a picture); want / need / flaw / arc / voice; the body (rigged library body or block-out); a Tripo 3D model, which can be rigged. | `phases/cast-phase.tsx`, `components/studio/media-card.tsx` |
| **2 · World**, Environments | Image ⇄ 3D viewport. In 3D: pivot gizmos, axis navigator, view presets. The toolbar switches to object tools (colour, rename, to floor, animate, duplicate, delete) on selection. Refine by prompt; the vision check compares against the attached reference or the concept image. | `phases/environment-phase.tsx` |
| **3 · Direct** | ◀ beat ▶ at the top. Character (cast) / Scene (props and objects) / Audio / Camera tabs, "+" beside every track name. The playhead moves with time and can be dragged; − / + zoom the timeline; tapping empty lane space deselects. **Add character / Add object**: from the cast or set, the rigged body or prop library, a block-out from a few words, or Tripo. Selecting never switches the view; the selected subject gets a translucent move/turn gizmo. Action tools: Edit, **Path** (draw, drag or AI, plus two key lanes: *action* splits the clip into sections with their own motion and pose, *speed* splits the path into sections with their own pace, drawn as a speed graph), Motion, Pose, Facing, **Animate** (UniMate / Blender on RunPod, or an uploaded GLB), Split, Duplicate, Delete. Camera: one shot lane; **Add shot**, then **Framing** (Where / Height / Size, On, Look at), **Key here** at the playhead, **Shot** (handheld), **Cut here**, Delete. A **Blocks / Rigged** pill beside the 3D view swaps the bodies. Audio: **Generate** makes every line of the beat in each character's ElevenLabs voice, plus the sound effects. | `phases/timeline-phase.tsx`, `components/studio/timeline/*` |
| **4 · Video** | Two layers on one timeline, plus music. **Video**: sequences of 10/15/30 s or less, showing the animatic until generated. **Generate** films the animatic of every sequence that has no video yet and sends it with the prompt and references (MiniMax H3 direct, or Seedance, H3 Lite, Gemini Omni, Kling and H3 Reference on Replicate); it stops at the first failure. An animatic that changed since it was filmed is filmed again. **Titles**: titles, captions and labels drawn in code (`lib/overlay.ts`) above the video, so changing them never costs a render; the preview and the export share one renderer. **Export** records the edit, titles and music to MP4/WebM in the browser. **Prompt pack** downloads a ZIP: every sequence's prompt for each video model, the shots, a shot list, references, the script and the plan. | `phases/video-phase.tsx`, `lib/overlay.ts`, `components/studio/render/*` |

### New projects: AI-coded scenes

Projects made since the redesign (`project.engine === "scenes"`) go **Idea → Script → Breakdown → World → Direct → Video**. Older projects and the samples keep the block timeline described in the rest of this file.

| Step | What happens | Where in code |
|---|---|---|
| Breakdown | Every script beat becomes directed beats: action, poses, path in metres, staging, camera, cut, sound, label. What was guessed is marked. **Educational** projects follow question, explanation, worked example, common mistake, recap. | `lib/directed.ts`, `phases/story-phase.tsx` |
| World | Text and picture cards: several views of each character and place. No 3D set editing. | `phases/world-cards.tsx`, `lib/world.ts` |
| Direct | The AI writes three.js code for one beat at a time, which is run, measured and reviewed, up to three rounds; the best is kept. Tabs **2D, 3D, Camera, Audio** show what the scene really does, and mark what differs from the plan. Approving a beat locks it. | `components/studio/direct/`, `lib/scene/` |
| 2D layer | Labels, titles, arrows and sketches on a beat, in seconds from its start. They can follow a character. Finished ones are drawn over the video; sketches only guide the scene writer and the prompt. | `lib/overlay.ts` |
| Video | Animatic, first frame, or **words only**. Every action, time and position is in every model's prompt; when one is too long, whole sentences of less importance go first. | `lib/scene/segment.ts`, `lib/render.ts` |

**AI-written code is sealed.** It runs in a Web Worker (`scene-runtime/`) inside `public/scene/frame.html`, an iframe with `sandbox="allow-scripts"` and a policy that allows no network. Only pictures and numbers come back. There are limits on time and scene size, and a scene that hangs is removed without freezing the app. `npm run scene` builds the worker; `dev`, `build` and `test` do it for you.

Without `OPENAI_API_KEY` every step still works with plain drafts. `OPENAI_SCENE_MODEL` chooses the model that writes scenes.

**Undo and versions.** Every stage has Undo, Redo and Versions. Undo covers the current session (`lib/history.ts`) and never removes a generated video. A version is saved before each AI change, and the last 12 per project are kept on the device (`lib/versions.ts`). Projects saved in the older five-stage format are upgraded when they load (`lib/migrate.ts`).

### New version: the animation editor (`project.engine === "beats"`)

The studio home asks **What is the film about?** and the film goes through five steps, always at the top of the page: **Script → World → Animatic → Motion → Export**. There is no length to choose. A film is a list of scenes and only the open scene is on the timeline, so a long film stays light.

| Step | What happens | Where in code |
|---|---|---|
| Script | An idea or a pasted script becomes scenes, and each scene becomes beats: one action, who does it, what is heard, what is said. Without an OpenAI key a built-in reader splits your own words. | `components/film/script-page.tsx`, `lib/film/read.ts`, `write.ts`, `app/api/ai/film/route.ts` |
| World | Characters and places as 2D pictures first, with a body per character: weight, squash and looseness, used in every scene. | `components/film/world-page.tsx`, `lib/film/film.ts` |
| Animatic | Lays a scene out from its script: characters placed, shots cut and framed by the camera rules, a sound on every action that makes one. Everybody holds a drawing until motion is made. | `lib/film/layout.ts`, `lib/beats/shot-plan.ts`, `hold.ts` |
| Motion | Generates the movement of the open scene, beat by beat. | `lib/film/ai.ts`, `components/film/scene-editor.tsx` |
| Export | Saves a scene or the whole film as a video with sound, or renders its shots with AI video models and keeps several takes to choose from. | `components/film/record.ts`, `export-panel.tsx`, `lib/film/render.ts` |

**The library** (`/studio/library`) keeps characters, places and whole scenes for every film of one account. A film holds a copy: changing it leaves the library alone until **Save the changes to your library** is pressed, and the other way round. `savedAs` on the copy says which item it is. A saved character keeps its body, voice, pictures and skin; a saved scene brings its people, its place and its animation, but not its rendered takes. Characters and places can be added under the prompt of a new film, and the script is written with them. It is stored on the device and synced per item to `library_items` (`supabase/migrations/20261230100000_library.sql`); until that migration is run it stays on the device. Code: `lib/saved/`, `components/saved/`, `app/api/library/`.

**Sounds belong to actions.** A clip that is linked to a beat stores its distance from it, so dragging the action drags the sound (`lib/film/sounds.ts`). Until a clip is recorded the browser makes a stand-in (`lib/film/foley.ts`). Effects come from our own Stable Audio 3 worker when `RUNPOD_SFX_ENDPOINT_ID` is set (free for users, as jobs), and from ElevenLabs otherwise. The timeline filters are Characters, Things, Place, Camera and Sound (`components/beats/timeline.tsx`).

Older projects open as before. The sample **Down the palm** recreates a character sliding down a tree in two main beats, checked against ball positions measured from the reference. **The long way home** does the same for a seated character making a point: its head and hand stay within 2% of the body's height of the measured arcs, on average.

| Part | What it does | Where in code |
|---|---|---|
| Physics rig | Every beat of a character: a start, a wind-up, an action and an end (`beat.rig`), and nothing drawn between them. The Momentum solver works out the rest: springs store the energy, energy sets speed and height, what is left of a landing goes into the next wind-up, and touched objects are hit, pushed, thrown or caught. Eighteen moves are recipes for it; gestures, seats, walks, talk and older key poses are turned into it by `physical.ts`. A walk winds up and stops on the springs, with the steps carrying it along its path. | `lib/momentum/`, `lib/beats/rig.ts`, `actions.ts`, `physical.ts`, `sample-run.ts` |
| A beat by hand | **New beat** on a character's row (or a double-click there) opens the last pose. First pose, wind-up and last pose are pulled by their handles or taken from ready poses; the wind-up is worked out until somebody pulls it (`rig.auto`), and the first pose is the last pose of the beat before. Stays, Walks, Runs or Jumps says how it gets there. The stage shows the frames the physics filled in, coloured by phase. | `lib/beats/by-hand.ts`, `rig-edit.ts`, `components/beats/rig-stage.tsx` |
| Look and Edit | While looking, no drag on the stage, the plan or the timeline changes anything. **Edit** (or the E key) switches handles and dragging on. A press on nothing lets go of the selection. | `components/beats/state.ts` (`editing`, `mayEdit`, `letGo`), `components/film/scene-editor.tsx` |
| The floating prompt | A round button at the bottom of the screen. With something selected it offers a few icons for it (poses, feel, mood, next; new beat, moves, body; framing, camera; sound), each opening the prompt with its own options. Words also change a shot (`shot-words.ts`). Brings missing characters and objects on stage. | `components/beats/prompt-bar.tsx`, `lib/beats/cast.ts` |
| Beats | Anticipation, action, settle, path, timing, spacing, weight and force, driver, secondary motion, intent. Beats overlap per element. Each layer can be suggested again or locked. | `lib/beats/types.ts`, `direct.ts`, `components/beats/inspector.tsx` |
| Ball body | Seven balls (hips, chest, head, hands, feet) with squash, stretch, overlap and planted feet. A pure function of time, so playing, exporting and tests agree. | `lib/beats/engine.ts`, `poses.ts`, `moves.ts`, `components/beats/ball-body.tsx` |
| Key poses | The older way, kept for beats made before: three to six drawn poses (`beat.poses`) with the frames between worked out from easing. **Use physics** under the stage hands such a beat, or the whole scene, to the rig. | `lib/beats/pose-tools.ts`, `components/beats/pose-panel.tsx` |
| Pose tool | Works on one layer at a time: the body (hips, chest, head, shoulders), then hands and feet, then elbows and knees. | `components/beats/stage-3d.tsx` |
| Acting | A manner per character (everyday, worn out, elegant and so on) turns a thin direction such as "sits" into poses that fit who it is and the seat that is there. The sample **Eight ways to sit** tests it. | `lib/beats/acting.ts`, `skill.ts`, `sample-sits.ts` |
| Physics clean-up | A strength from 0 to 100% per beat: contacts lock, nothing passes through blocks, held poses balance, falls follow gravity. The drawn poses are never overwritten. | `lib/beats/physics.ts` |
| Reactions, references | Others on the stage offer reactions to accept or dismiss. Numbers measured from a good beat can be saved, and the closest are shown to the AI. | `lib/beats/react.ts`, `library.ts` |
| Camera moves | Fourteen presets per shot with spacing, distance and reverse. | `lib/beats/camera-moves.ts`, `components/beats/camera-panel.tsx` |
| Script to shots | Reads the beats of a scene and plans its cuts, framings and camera moves by pace, with a check of the cuts. Called when a scene is laid out and by **Cut it again**. | `lib/beats/shot-plan.ts`, `lib/beats/camera-skill.ts`, `docs/reference-camera.md` |
| Storyboard | A second view of the Animatic: one frame for each key spot of the scene, seen through the shot's own camera. A frame can be drawn with Nano Banana from the blocked-out still and the character pictures. | `components/film/storyboard.tsx`, `lib/film/board.ts` |
| One generation per shot | Everything that happens in a shot is written in one call: the ball, the one who has it and the one who guards. | `components/beats/generate.ts`, `lib/beats/ai.ts` |
| Contact rules | A ball is in a hand, on the floor or in the air on a true arc; feet stay on the ground; two bodies do not share a spot; a shuttlecock goes from racket to racket. They run after every answer, from a model or from the built-in reader. | `lib/beats/contacts.ts` |
| Sets and staging | A place is built from its own words out of real-size pieces (court, hoop, net, fence, stalls, robot), and people stand where the script puts them. | `lib/world/kit.ts`, `robot.ts`, `lib/film/staging.ts` |
| Match the picture | Reads a generated picture of a person or place and sets the block-out's colours, clothes and pieces from it. | `lib/world/look.ts`, `match.ts`, `app/api/ai/match/route.ts` |
| Model choice | Fast, balanced or best, in the prompt bar and in Models. Falls back to GPT-5.5 when an account cannot use the chosen one. | `lib/ai-options.ts`, `lib/ai-choice.ts`, `components/film/models.tsx` |
| Four scene test | `/studio/sample-sunset-games`: 63.5 s staged by hand against a reference, not linked from the home page. | `lib/film/sample-sunset.ts` |
| Free arcs | A detail tool: one ball can leave the key poses and get a line of its own. `beat.free` holds each ball's own keys at its own times, in body heights from where the character stood; smooth arcs run through them. **Turn into free arcs** converts an older move, and pulling a ball adds a key. | `lib/beats/engine.ts`, `arcs.ts` |
| Speech | A line gives timed syllables, one strong word per phrase, mouth shapes, head squash and stretch, and gestures. Timing is estimated from the text, not from audio. | `lib/beats/speech.ts` |
| Faces | Sprites cut from one sheet and curved onto the head ball, chosen per beat or by its intent. To replace the sheet, change `public/beats/faces/base.png` and the boxes in `faces.ts`. | `lib/beats/faces.ts`, `components/beats/face-sprite.tsx` |
| Motion check | Measures straight swings, balls that peak together, sliding feet, reaching too far, going through things, dead holds and framing. Shown beside each beat, and sent to the AI for one correction. | `lib/beats/critique.ts` |
| Turning around a beat | With a beat selected, drag the stage to turn around it. Deselect to return to the shot camera. Play loops only the selected beat; with none selected it plays everything. | `components/beats/stage-3d.tsx`, `lib/beats/clock.ts` |
| Layout | A plan from above for each shot, with composition rules that place the camera and cast, and a check of the result. | `lib/beats/compose.ts`, `components/beats/plan-view.tsx` |
| Words to beats | `/api/ai/beats` with an OpenAI key: the model gets where everything is from the actor's side, a picture of the shot and the beats around it, then sets what the physics starts from: wind-up, strongest moment, last pose, power, snap and holds. It never draws the motion; a built-in reader without one or when the call fails. | `lib/beats/ai.ts`, `skill.ts`, `scene-words.ts`, `components/beats/generate.ts` |

### The camera system (`lib/camera.ts`)

One camera per shot, described by **keys**. Each key answers three questions about one subject or a group:

| Question | Choices |
|---|---|
| Where | **front** · **side** · **back** (side keys pick left or right) |
| Height | **low** · **eye** · **high** |
| Size | **wide** (whole body with room) · **medium** (head to below the knees) · **close** (head to mid-thigh) |

That is 27 framings, and they cover every moment of both reference films. A key can also **look at** someone else, which gives over-the-shoulder and reaction shots. The camera rides with its subject (it moves when they move and swings round when they turn) and blends between keys on a monotone spline, so moves are two framings: back → front on a moving subject is an overtake, front → side → back an orbit, wide → close a push-in, high → low a crane down, a key on one subject then another a reveal. A shot with several keys is a oner; `handheld` is the one shot-level switch. The lens stays wide (24–28 mm), as in the references.

`describeCamera()` turns any shot into a sentence, and a multi-key shot into a one-take description with timed framings ("at 8.5 s the camera overtakes him and leads, close"), which is what the render prompt uses. `blockingWords()` projects every character through the shot camera to say where they sit in frame ("Chase: frame left, mid-ground, turned to frame right").

### Bodies, keys and generated motion

**Blocks are the default body.** Each character is two boxes, a body slab and a head cube, coded **front red, sides green, back black**, with a cap in their hair colour; postures (stand, sit, kneel, crouch, lie) change the slab, a few gestures show one arm block, and moving bodies lean into turns. No limbs move: the video model animates them. Cars are box cars with a yellow front bumper, headlights and tail lights. Characters can ride: in a vehicle seat, or with a board under their feet.

The **Blocks / Rigged** toggle (`project.bodies`, on the Direct preview and the cast sheet) swaps in the rigged base bodies shared with Aesyr Studio (`public/characters/base-{regular,female,strong,big}.glb`, `components/three/rigged.tsx`). They are posed by the same action rig as the block-out mannequin: each joint's rotation is applied in character space over the bone's rest pose, after turning the library's A-pose limbs to hang down, so colours, height and build stay customisable. Robots, creatures and props keep the block-out (`components/three/mannequin.tsx`); a Tripo model replaces either when rigged bodies are on.

Actions are clips (motion + pose + path). `motionKeys` / `sections` and `timing` (`lib/keys.ts`) split a clip into motion sections and speed sections. An action's `clipUrl` (from **Animate**: UniMate for rigged bodies, Blender recipes for object models, both on the RunPod workers in `../aesyr-studio-v2/workers`, or an uploaded GLB) plays instead of the built-in motion without touching the timeline or the cameras.

The library bodies' licence was not in the archive they came from: confirm it allows shipping them before a public launch.

## Run it locally

```bash
cd frontyr-ai
npm install
cp .env.example .env.local   # optional: without keys you get offline mode + guest sign-in
npm run dev                   # http://localhost:3000
```

```bash
npm test          # camera solver, timeline builder, segmenting, prompt compiler, AI mappers
npm run typecheck
npm run lint
```

Two fully directed samples are in *My projects* (`lib/sample-registry.ts`), so you can try the Direct and Video stages straight away:

- **Night Courier** (`lib/sample-courier.ts`): four block-out oners (a skater through a night market, a driver in traffic, a dropship bay, a garage), recreated key by key from `docs/reference-oner-blockout.md`.
- **Lab Short** (`lib/samples.ts`): a cut-up dialogue short built from `docs/reference-lab-short.md`.

The `blockout-oner-previz` Claude skill (kept in the `worker-image` repository) directs a oner in this style: breaking down a reference, the key grammar, bodies and cars, and a frame-by-frame comparison against the reference (`scripts/frames.cjs`, `scripts/compare.py`).

## Deploy (Vercel)

1. Import the repo into Vercel and leave **Root Directory** empty (the framework is detected automatically).
2. Add the variables from `.env.example`. At minimum: `APP_URL`, `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OPENAI_API_KEY`.
3. **Supabase** (project *Frontyr ai*): apply `supabase/migrations/*.sql` once (Supabase SQL editor, `supabase db push`, or the Supabase connector). It creates the tables, the credit, payment and rate-limit functions and the private `frontyr-media` bucket. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. Optional providers: `MINIMAX_API_KEY` and/or `REPLICATE_API_TOKEN` for video and Nano Banana images, `PAYSTACK_SECRET_KEY` for top-ups (Paystack webhook: `https://<your-domain>/api/billing/webhook`).
5. In Google Cloud Console, add `https://<your-domain>/api/auth/callback/google` as an authorized redirect URI.

AI routes declare `maxDuration = 300` because script and timeline generation with a reasoning model can take a minute or more. Check that your Vercel plan allows functions to run that long.

## Architecture and security

- **Auth:** Google OAuth 2.0 with PKCE and state (`arctic`), then an HS256-signed, httpOnly, SameSite=Lax session cookie (`jose`). `proxy.ts` gates `/studio/*`; every API route checks the session itself. Post-login redirects only accept same-site paths.
- **AI:** every call is server-side (the key never reaches the browser), uses strict JSON-schema Structured Outputs validated by Zod, and its output is clamped and sanitised before it touches a project (`lib/ai/map.ts`). Inputs are size-limited and validated.
- **Abuse and cost:** a per-user burst limit (20/min) and a daily AI budget (`AI_DAILY_LIMIT`, weighted: images cost 5, scripts 3), kept in Supabase (`fy_rate_limit`). Also put a hard monthly cap on the OpenAI project key.
- **Data:** IndexedDB holds the working copy on the device (works offline, instant edits). With Supabase set, Google users sync each project as one `jsonb` row, debounced. `fy_save_project` refuses to overwrite an id that belongs to someone else. Every table has RLS on with no policies and every function is revoked from `anon`/`authenticated`, so only the server's secret key can reach them.
- **Media:** the browser uploads straight to a private Supabase Storage bucket through signed upload URLs; `/media/...` checks the session and redirects to a 15-minute signed link. Allowed types are images, audio, video and GLB, up to 50 MB.
- **Headers:** CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and `Permissions-Policy` are set in `next.config.ts`.

### Credits and video generation

- **Credits** (`lib/server/credits.ts`): every paid action has a price. Text calls cost 1–2, pictures 1–2 on WaveSpeed (Seedream 1, Nano Banana 1, GPT Image 2; GPT Image straight from OpenAI 4), voices 1, video 2–12 per second by model (25 credits per US dollar of provider cost). Credits are charged up front in `fy_charge` (one conditional `UPDATE … WHERE balance >= n`), so concurrent requests can't overspend. They are refunded automatically if the call fails, or if a video job fails later (once, `fy_refund_job`). Every change goes into `credit_ledger`. New accounts (Google or email) get `SIGNUP_CREDITS`. Top-ups are Paystack checkouts (`lib/server/billing.ts`), granted once per reference by the signed webhook or the return page, and only if the paid amount matches.
- **Video** (`lib/server/video.ts`): MiniMax direct and Replicate, ported from Aesyr Studio. The model catalogue is `lib/video-options.ts`, the per-model request body `lib/video-input.ts`. Clips are 4–15 s. A job is completed by a signed provider webhook or the client's poll (every 6 s), and the MP4 is copied into Supabase Storage because provider links expire. A paid submission is never retried: if it can't be confirmed the job becomes `needs_review` and keeps its credits until someone checks the provider dashboard.

### Capacity (1,000+ users)

The app is stateless serverless with no connection pool (Supabase is reached over HTTPS), and most editing is client-side, so 1,000 concurrent users costs very little to host. The real limits are OpenAI throughput and spend:

- Raise your OpenAI usage tier.
- Keep the daily budget on.
- Image and vision calls are the expensive ones. Cache them per project; never regenerate on view.

## Folder map

```
app/                    routes: / (home) · /signin · /studio · /studio/new · /studio/[id] · /api/*
components/ui/          shadcn-style primitives + pro-sign-in-animation.tsx
components/film/        the five steps of a film: script, world, scene editor, sound, recorder, export
components/studio/      rail, workspace, tool dock, media card, undo and versions, the four stages (phases/), timeline/ (tracks, panels, scene) and render/ (lanes, player, recorder)
components/three/       mannequin (block bodies + action rig), primitives (incl. box car), stage, environment editor
lib/                    types, migrate, stages, store, history (undo), versions, overlay (2D layer), camera, scene-state, build-timeline, render, timeline-ops, sync
lib/ai/                 OpenAI client, schemas, prompts, mappers, offline fallbacks
lib/server/             env, session, http (auth + rate limit wrapper), supabase, db, storage, credits, providers, video, images, billing, google
supabase/migrations/    Postgres schema, functions and the private media bucket
tests/                  vitest
```

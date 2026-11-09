<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Course content (courses/units/lessons/steps/assets/questions/vocabulary/rubrics) lives in the database; `src/lib/engine.ts` stays pure and receives that data as arguments — engine and content stay separate so a new course needs no code change.
- Every app table carries `owner_id` with an `owner_id = auth.uid()` RLS policy; the browser client reads/writes directly under RLS (no server functions needed for owner-scoped CRUD).
- Uploaded courseware goes to the private `courseware` bucket under `<uid>/<courseId>/…` and is shown via short-lived signed URLs.
- Replace uploaded courseware by committing the new asset reference before deleting old bytes; clean up the new upload on write failure so existing lessons remain usable.
- New sign-ups get a sample course via the `seed_demo_course` trigger; course duplication goes through the `duplicate_course` RPC.
- Lesson preparation is one page (`/courses/$courseId`, lesson chosen by `?lesson=`); per-item content, triggers and remediation are edited inside step cards, course-wide commands and scoring live in the settings dialog — no per-entity tab routes, so teachers work in teaching order.
- The projector window (`/projector/...`) mirrors the console over a `BroadcastChannel` named `classroom-<lessonId>`; the console is the only place that judges and records, so results are never double-counted.
- Experiment web pages report results with `parent.postMessage({ type: "lab-result", student: string[], ok?: boolean })`; any page following this contract can be uploaded and auto-scored.
- Courseware shipped with the platform (sample animation, A9 lab) lives in `public/courseware/` and is referenced via `assets.page_url`; teacher uploads use private storage instead.
- System control phrases (stop, confirm, next, judge…) have built-in fallbacks in the engine so a course's vocabulary can never disable them.
- Class events are written to `session_events` through a sequential queue with client timestamps so the review timeline keeps real order.
- The teaching assistant agent calls DeepSeek only from server functions (`src/lib/assistant.functions.ts`, key `DEEPSEEK_API_KEY`); the model returns proposed ops that `src/lib/assistant-ops.ts` validates, the teacher confirms, and the browser applies under RLS with undo records in `assistant_actions` — so AI never writes to a course unreviewed and every change can be reverted.
- In class, keyword matching runs first and the AI is consulted only when it misses; questions with no options are graded by the AI against the stored reference answer.
- The voice assistant is a full-duplex Doubao realtime call (`src/lib/voice-call.ts`, `src/components/voice-bot.tsx`) proxied through `/api/voice` (Worker in `src/server.ts`, dev plugin in `vite.config.ts`) with `DOUBAO_API_KEY` server-side; pages expose abilities via `useVoiceAgent`, and course edits still go through DeepSeek ops + teacher confirmation — so the key never reaches the browser and voice never writes unreviewed.
- Post-class review (`reviewSession`) and handout lesson-building (`add_exercise` op) also go through DeepSeek server functions; reviews are generated on demand and not stored, so they always reflect the latest records.

- Course metadata edits use the same validated assistant ops, confirmation and undo pipeline as lesson edits; both voice and text report the actual write result rather than assuming success.

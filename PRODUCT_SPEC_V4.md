# Rozgaar Connect PRO — Product & Brand Phase 3

## Employer posting policy
- Every registered employer account receives 20 free job-post submissions.
- This is a lifetime allowance per employer UID, not 20 simultaneous active jobs.
- Once the allowance is used, an active, server-verified employer membership is required for further submissions.
- Employer-submitted vacancies enter `pending_review`; only trusted automated checks or moderation can publish them.
- Official-source automated imports remain separate from employer-submitted posts.
- Membership price for employers is not yet set; do not assume the job-seeker Rs. 500 plan applies.

## Implemented in source
- Employer navigation destination and premium employer-facing screen.
- Callable `postEmployerJob` endpoint with server-side transaction and quota enforcement.
- Required field validation, HTTPS application URL check and future ISO deadline check.
- Employer submissions stored separately with `pending_review` status.
- Employer free-post counter stored server-side; clients cannot increment it directly.

## Music / sound design
A premium career app should not play a sound on every tap by default: it can become irritating and inaccessible. Use short, quiet, optional UI feedback for important successful actions only (job saved, application link opened, post submitted, membership activated), with a persistent mute setting. Never add background music that starts unexpectedly. Respect Android silent mode and accessibility preferences. The current build includes the sound design specification; the audio playback preference still needs implementation and testing.

## Logo reveal transition storyboard (about 2.5 seconds)
1. Deep navy background fades in.
2. Gold road stroke draws upward, forming the forward arrow.
3. The R emblem resolves with connected candidate icons.
4. ROZGAAR wordmark appears with a subtle metallic highlight.
5. CONNECT ribbon slides in; tagline fades in.
Use a short original instrumental sting only if the user has sound enabled; provide a skip/mute option.

## Languages
User-facing product requirements: English, Urdu and Sindhi. The current UI has a language toggle prototype; complete localization requires a translation resource for every screen, RTL layout testing for Urdu, and native review of Sindhi translations.

## Not yet production-ready
- Firebase Auth employer registration / claims and account verification.
- Real payment gateway and server-side employer subscription entitlement.
- End-to-end job posting form and submission confirmation.
- AI-powered extraction/translation; all translations must be checked before publishing.
- Actual WhatsApp Business provider, opt-in template approval and sending.
- Production sound effects and mute preference.
- Real feed registry and source-specific parsing.
- APK build, device QA, privacy policy and Play Store compliance.

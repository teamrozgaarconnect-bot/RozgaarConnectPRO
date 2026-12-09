# Rozgaar Connect Pro v3 — automated job information for Pakistan

## Confirmed product configuration
- Coverage: all Pakistan and every job category.
- Publishing: automatic for records that pass the configured source allowlist, HTTPS, required-field and future-deadline checks.
- Ambiguous or incomplete records remain unpublished for review. This exception is essential to avoid false job information.
- User value: vacancy discovery, eligibility explanation, skill matching and optional premium WhatsApp alerts.
- Premium price target: PKR 500/month.

## Implemented in this phase
1. Expanded job-category taxonomy and Android category filter.
2. Multi-source scheduled feed importer (RSS/Atom and JSON feed formats).
3. Source-domain allowlist checks and deterministic auto-publish gate.
4. Missing/invalid deadline or incomplete records are held as `pending_verification`.
5. Daily automation run metrics and per-source error status.
6. Callable preliminary skill/education keyword matcher against published vacancies.
7. WhatsApp alert preference saving with explicit opt-in and E.164 number validation.
8. Example source registry configuration.

## Important limitation: what "AI automatically publishes verified jobs" means here
This phase implements automatic publishing based on strict deterministic checks, not an AI model certifying truth. A model cannot independently prove that a job is real. To safely automate publication, configure only trusted official or authorized employer feeds, verify their domains, require future ISO deadlines and core job fields, and keep uncertain records out of public listings. An AI provider can later summarize criteria and classify categories, but must not override failed verification gates.

## Add job sources
Create Firestore documents in `jobSources` using fields:
- `name` string
- `enabled` boolean
- `type` string (`rss` or `json`)
- `format` string (`rss` or `json`)
- `feedUrl` HTTPS URL
- `allowedDomains` array of exact trusted domains
- `organization` string
- `category` one of the supported categories

Start with official government department/public service commission feeds and employer-authorized career feeds. Add banks, universities, hospitals, NGOs, IT, engineering, skilled trades and other categories as trusted feeds become available. Do not scrape sites against their terms or use guessed feeds. A feed's domain must be the domain of the job's source URL, not merely the aggregator.

## Vacancy feed schema
For JSON feed items use:
```json
{
  "title": "Job title",
  "organization": "Employer",
  "category": "Government",
  "location": "Karachi, Sindh",
  "education": "Bachelor's degree in ...",
  "age": "As stated in notice",
  "experience": "As stated in notice",
  "domicile": "As stated in notice",
  "skills": ["Skill 1"],
  "documents": ["CV"],
  "deadline": "2027-01-31",
  "description": "Vacancy details",
  "sourceUrl": "https://official-domain.example/jobs/123"
}
```
Dates must be ISO `YYYY-MM-DD`. RSS standard fields are imported conservatively; custom eligibility fields may need a source-specific adapter.

## Deploy
- Create Firebase project, add Android app `pk.rozgaarconnect.app`, download `google-services.json` into `app/`.
- Enable Authentication and Firestore.
- Configure source docs in `jobSources`.
- Install Firebase CLI, run `firebase init functions firestore hosting`, select Node.js 20 and set region `asia-south1`.
- Deploy functions and Firestore rules.

## WhatsApp production requirements
Preference storage is implemented, but message sending is not activated. Configure WhatsApp Business Platform or an approved BSP, business verification as required, approved templates, secrets, webhook delivery status and unsubscribe handling. Only message opted-in active premium members. Provider and message charges may apply.

## Payments
PKR 500/month is the planned price. Payment collection and recurring subscription verification are not included in this phase. Add a supported Pakistan merchant gateway, server-side order creation, signed webhook verification, renewal/expiry handling and refund controls. Never trust a client-side "payment successful" flag.

## Security / quality
- Set admin custom claims only from a trusted owner environment.
- Restrict vacancy writes and publication to trusted server/admin paths.
- Keep audit logs for automated imports and admin edits.
- Verify job notice source and deadline; expire outdated jobs.
- Never claim guaranteed eligibility or selection.
- Publish privacy policy, terms, data deletion and WhatsApp opt-out process.

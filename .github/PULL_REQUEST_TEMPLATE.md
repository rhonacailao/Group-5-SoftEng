## Description
Briefly describe the changes introduced in this PR and why they were made.

## Related Issue / Task ID
- **Task ID:** 
- **Assigned Team Member:** 
- **Role:** 
- **Related Issue:**

## Type of Change
- [ ] New feature / Sprint task
- [ ] Bug fix / refactor
- [ ] Database migration / schema change
- [ ] Documentation / Scrum artifact

## Deployment & Environment Notes (Vercel / Supabase)
- [ ] Vercel preview deployment (`group-5-soft-eng` / `group-5-soft-eng-backend` / `hope-erp-group-5`) is **Ready** and verified without build or runtime errors.
- [ ] Any new environment variables (e.g., `DATABASE_URL`, `VITE_API_URL`) are documented in `backend/.env.example` or `docs/` with safe placeholders.
- [ ] Database migrations (if any) are added as new timestamped files in `supabase/migrations/` and approved before applying.

## Definition of Done Checklist
### Quality & Verification
- [ ] Code has been self-reviewed and has no leftover debug/console statements.
- [ ] Acceptance criteria from the linked issue are fully met.
- [ ] Quality gates pass (`npm test` in backend, `npm run build` / `lint` in frontend).

### Security & Data Standards
- [ ] Server-side authentication and permission checks applied (`requireAuth` and `requirePermission` where applicable—not UI-only hiding).
- [ ] No hardcoded passwords, tokens, or `.env` secrets committed.
- [ ] Data conventions followed (soft delete/restore, derived totals/prices, audit log entries, and RLS enabled on new tables).

### Review & Process
- [ ] Peer review completed and approved by at least 1 teammate (not the author).
- [ ] All conversation threads and comments resolved.
- [ ] Sprint Task Plan row updated with PR link (`Status = Merged` once merged).
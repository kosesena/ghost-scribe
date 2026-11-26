---
inclusion: manual
---
# Demo check

Run before a demo. Invoke with `/demo-check` or `#demo-check`.

1. Run `npm test` and `npm run check:pbt`; both must pass.
2. Confirm every file in `data/patients/` has `synthetic: true`.
3. Confirm `shared/rules.ts` rules all have a `source`.
4. Confirm `.env.local` exists on the server machine and is not tracked or edited by you.
5. Report any failure. Do not fix warning behaviour outside `shared/rules.ts`.

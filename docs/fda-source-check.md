# FDA source check: R14, R16, R18, R20

Checked against openFDA (`https://api.fda.gov/drug/label.json`), fetched with the `fetch` MCP server. openFDA `last_updated` was 2026-11-26. Quotes are under 25 words. Demonstration only, not clinical use.

| Rule | Pair | Verdict |
|---|---|---|
| R14 | digoxin + verapamil | supported, source text edited |
| R16 | lithium + ACE inhibitor | supported, source text edited |
| R18 | clopidogrel + omeprazole | supported, no change |
| R20 | beta blocker + verapamil | needs change, source text edited |

## R14 digoxin + verapamil

- Label: Lanoxin (digoxin) injection, Covis Pharma US (query `brand_name:"Lanoxin"&limit=1`)
- set_id: `9ec84cac-6ecc-43dc-8006-6ccc029e2707`
- effective_time: 20251017 (version 10)
- Section: 7.2 Pharmacokinetic Drug Interactions; 7.3 Potentially Significant Pharmacodynamic Drug Interactions
- Quote 7.2: "Digoxin concentrations increased less than 50% ... Verapamil NA 24%" (column "Digoxin AUC Increase")
- Quote 7.3: "Additive effects on AV node conduction can result in bradycardia and advanced or complete heart block." (row: beta-blockers and calcium channel blockers)
- Verdict: supported. The old source text said "tablets" and "raises serum digoxin concentration". The label I read is the injection label, and its serum concentration column is "NA" for verapamil (AUC +24%). Source text changed to name the injection label, 7.2 and 7.3, and say "increases digoxin AUC".
- Not read in full: the two Lanoxin tablet labels (`d91e3646-4c63-4512-ab22-db39c085c4dc`, 20241205; `f6c7ca21-1c76-4838-8fb9-e1bec6001d8b`, 20190508). A search showed that both mention verapamil in Drug Interactions. I did not read their text.

## R16 lithium + ACE inhibitor

- Label: Zestril (lisinopril) tablets
- set_id: `838c2d78-d2d8-4981-9ec9-e50ef9e1a5d8`
- effective_time: 20250102
- Section: 7.5 Lithium
- Quote: "Lithium toxicity has been reported in patients receiving lithium concomitantly with drugs, which cause elimination of sodium, including ACE inhibitors."
- Verdict: supported. The old text said "increased serum lithium levels". The label says lithium toxicity and "Monitor serum lithium levels", not a rise in levels. Source text changed to "lithium toxicity reported with ACE inhibitors" and the section number added.

## R18 clopidogrel + omeprazole

- Label: Plavix (clopidogrel) tablets, sanofi-aventis
- set_id: `de8b0b67-eb25-4684-83b5-7ad785314227`
- effective_time: 20250530
- Section: 5.1 Diminished Antiplatelet Activity in Patients with Impaired CYP2C19 Function (also 7.2 Omeprazole or Esomeprazole)
- Quote: "Avoid concomitant use of Plavix with omeprazole or esomeprazole because both significantly reduce the antiplatelet activity of Plavix."
- Verdict: supported. No change.

## R20 beta blocker + verapamil

- Label named by the rule: Calan (verapamil HCl) tablets. openFDA has no label with brand name Calan. `brand_name:"Calan"`, `"Calan SR"` and `Calan*` all return 404, and no Pfizer verapamil label is indexed.
- Label used instead: Verapamil hydrochloride extended-release capsules, Mylan Institutional (ANDA075138)
- set_id: `3bee2d26-138c-4641-a217-a38d3d657461`
- effective_time: 20250722 (version 17)
- Section: Precautions, Drug Interactions: Beta-Blockers
- Quote: "there have been reports of excess bradycardia and AV block, including complete heart block, when the combination has been used"
- Verdict: needs change. The claim is supported by the verapamil label. The Calan source could not be confirmed. Source text changed to the label above. I used it as a public verapamil label with this interaction, not as the Calan label.
- Open: the Calan label could be checked on DailyMed or another public source, and the source text switched back if wanted.

## Tests

`npx vitest run tests/rules.test.ts tests/rules.property.test.ts tests/check.property.test.ts`: 82 passed after the edits. Only the `source` strings of R14, R16 and R20 changed. Severity, text and drug pairs did not change.

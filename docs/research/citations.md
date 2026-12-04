# Rule citations checked against primary sources

Checked 2026-12-03 against eCFR (text as of 2026-12-01) with the Reg Z and Reg B official interpretations, the U.S. Code via GPO govinfo (uscode.house.gov section pages weren't loading), and CTIA's own PDF. Links: `https://www.ecfr.gov/current/title-<T>/section-<S>` and `https://www.govinfo.gov/link/uscode/<T>/<S>?link-type=html`. Not legal advice.

## Summary

- **Correct:** CLOSED_END_TRIGGER, INTRO_RATE, PROHIBITED_CLAIM, CREDIT_IMPACT, EMAIL_REQUIREMENTS, AFFILIATE_DISCLOSURE, REVIEW_MANIPULATION, MISLEADING_IMPRESSION, FALSE_URGENCY.
- **Imprecise:** APR_LABEL, PREQUAL_AS_APPROVAL, GOVERNMENT_AFFILIATION, SMS_OPT_OUT, FAIR_LENDING.
- **Wrong:** ACTUAL_TERMS, NMLS_ID, EQUAL_HOUSING.

## APR_LABEL: imprecise
- 12 CFR 1026.24(c): "it shall state the rate as an 'annual percentage rate,' using that term." Comment 24(c)-1: it "may be expressed using the abbreviation APR."
- Open-end: 1026.16(b)(1)(ii): "Any periodic rate that may be applied expressed as an annual percentage rate." Comment 16-1: terms need not "appear in any particular place in the advertisement," so "next to it" goes further than the rule.
- **Use:** `Reg Z, 12 CFR 1026.24(c) and 1026.16(b)(1)(ii)`

## CLOSED_END_TRIGGER: correct
- 1026.24(d)(2)(ii): "The terms of repayment, which reflect the repayment obligations over the full term." Comment 24(d)(1)-1: the down payment trigger "is limited to credit sale transactions," so the down payment is needed only "as applicable." Mortgage payment ads also need 1026.24(f)(3).
- **Use:** `Reg Z, 12 CFR 1026.24(d); mortgages also 1026.24(f)`

## INTRO_RATE: correct
- 1026.16(g)(3): "the term introductory or intro must be in immediate proximity." (g)(4) requires "When the promotional rate... will end" and "The annual percentage rate that will apply after." Deferred-interest "no interest" offers fall under 1026.16(h) instead.
- **Use:** `Reg Z, 12 CFR 1026.16(g)(3)-(4)`

## ACTUAL_TERMS: wrong paragraph
- 1026.24(b) is "Clear and conspicuous standard." Actually available terms is 1026.24(a): "shall state only those terms that actually are or will be arranged or offered." 1026.16(a) is identical and correctly cited. Comment 24(a)-1 allows "terms that will become available at a future date," so "offers today" goes further than the rule.
- **Use:** `Reg Z, 12 CFR 1026.24(a) and 1026.16(a); UDAAP, 12 U.S.C. 5531 and 5536`

## PROHIBITED_CLAIM: correct
- 12 U.S.C. 5536(a)(1)(B): unlawful "to engage in any unfair, deceptive, or abusive act or practice." 15 U.S.C. 45(a)(1): "unfair or deceptive acts or practices in or affecting commerce... unlawful." The FTC Act excludes banks (45(a)(2)), so it applies only if ClearPath is a nonbank.
- **Use:** `UDAAP, 12 U.S.C. 5531 and 5536(a)(1)(B); FTC Act Section 5, 15 U.S.C. 45(a)`

## CREDIT_IMPACT: correct
- No specific rule covers credit-score claims, so the general UDAAP ban is the right basis.
- **Use:** `UDAAP, 12 U.S.C. 5531 and 5536(a)(1)(B)`

## PREQUAL_AS_APPROVAL: imprecise
- 12 CFR 1014.3(q) covers "misrepresentations concerning whether the consumer has been preapproved or guaranteed." But Reg N covers only a mortgage credit product, "credit that is secured by real property or a dwelling" (1014.2), and only persons "over which the Federal Trade Commission has jurisdiction" (1014.1). For personal loans the basis is UDAAP alone.
- **Use:** `MAP Rule, 12 CFR 1014.3(q) (mortgage); UDAAP, 12 U.S.C. 5531 and 5536`

## NMLS_ID: wrong
- The SAFE Act requires originators to obtain "a unique identifier" (12 U.S.C. 5103(a)). Nothing in 12 U.S.C. 5101-5116, Reg G or Reg H puts it in ads. 1026.36(g) is "Name and NMLSR ID on loan documents": the application, the 19(e)/(f) disclosures, the note and the security instrument. Reg G 1007.105(b)(3) (bank MLOs) requires it in "the originator's initial written communication with a consumer."
- The ad requirement is state law, e.g. Iowa Code 535D.19: "clearly shown on all residential mortgage loan application forms, solicitations, or advertisements" (legis.iowa.gov/docs/code/2025/535D.19.pdf). Details vary by state, and the README's NMLS example rests on the same state laws.
- **Use:** `State mortgage licensing laws (e.g., Iowa Code 535D.19)`

## EQUAL_HOUSING: wrong basis
- 42 U.S.C. 3604(c) bans ads that indicate "any preference, limitation, or discrimination," but only "with respect to the sale or rental of a dwelling," and it requires no legend. Lending discrimination falls under 3605.
- Only regulated depository institutions must carry the legend: FDIC-supervised banks "shall prominently indicate in such advertisement" (12 CFR 338.3(a), met by the "Equal Housing Lender" logo), and likewise 12 CFR 128.4 (savings associations) and 701.31(d)(1) (federal credit unions).
- HUD 24 CFR 110.10(c) requires a poster "at all their places of business," not anything in ads, and 24 CFR part 109 is no longer in the CFR. For a nonbank lender the legend is good practice, not a federal requirement.
- **Use:** `Fair Housing Act, 42 U.S.C. 3604(c) and 3605; 12 CFR 338.3(a) for banks; ClearPath policy`

## EMAIL_REQUIREMENTS: correct
- 15 U.S.C. 7704(a)(3)(A) requires "a functioning return electronic mail address or other Internet-based mechanism." (a)(5)(A)(iii) requires "a valid physical postal address of the sender." 16 CFR 316.2(p) allows a registered PO box, and 316.5 bars fees or extra steps for opting out. (a)(5)(A)(i) also requires identifying the message as an advertisement, which the guidance omits.
- **Use:** `CAN-SPAM Act, 15 U.S.C. 7704(a)(3) and (a)(5)(A); 16 CFR 316`

## SMS_OPT_OUT: imprecise
- 47 U.S.C. 227 requires consent (227(b)(1)(A)(iii)) but has no per-text opt-out line. The FCC rule has one only conditionally. 47 CFR 64.1200(a)(10), as amended effective 2026-11-25 (91 FR 67219), lets a sender designate an exclusive way to revoke consent, and then "The caller must clearly and conspicuously disclose the designated method." A text meets this by including a standard word such as "stop" "in each text message." Without that designation, (a)(11) requires honoring revocation "by any reasonable means," with no per-text line.
- CTIA 5.1.3 (May 2023): "Message Senders should state in the message how and what words effect an opt-out." That is an industry standard carriers enforce, not law.
- **Use:** `TCPA, 47 U.S.C. 227(b); 47 CFR 64.1200(a)(10)-(11); CTIA Messaging Principles 5.1.3`

## AFFILIATE_DISCLOSURE: correct
- 16 CFR 255.5(a): "such connection must be disclosed clearly and conspicuously." 255.5(b)(11) covers affiliate commissions. 255.0(a) calls the Guides "administrative interpretations" of FTC Act Section 5, so cite that too.
- **Use:** `FTC Endorsement Guides, 16 CFR 255.5; FTC Act Section 5, 15 U.S.C. 45`

## REVIEW_MANIPULATION: correct
- An internal policy, so no legal citation is needed.
- **Use:** `ClearPath review policy`

## MISLEADING_IMPRESSION: correct
- **Use:** `UDAAP, 12 U.S.C. 5531 and 5536(a)(1)(B)`

## FALSE_URGENCY: correct
- **Use:** `UDAAP, 12 U.S.C. 5531 and 5536(a)(1)(B)`

## FAIR_LENDING: imprecise (the cited section changed in 2026)
- 1002.4(b) was rewritten effective 2026-07-21 (91 FR 21668): it now reaches statements the creditor "knows or should know would cause a reasonable person to believe" it would deny the application. Comment 4(b)-1.ii.A permits "Statements directed at one group of consumers, encouraging that group," so "young professionals" and "working dads" likely no longer violate it. Statements that "express a discriminatory preference or a policy of exclusion" ("not for retirees") still do.
- 1002.2(z) bases: race, color, religion, national origin, sex, marital status, age, public assistance, and Consumer Credit Protection Act rights. Familial status and disability are Fair Housing Act bases (3605; 24 CFR 100.120(b)(2), "discouraging the receipt of loans"), so they apply only to mortgages.
- **Use:** `ECOA, 15 U.S.C. 1691(a); Reg B, 12 CFR 1002.4(b); mortgages also 42 U.S.C. 3605`

## GOVERNMENT_AFFILIATION: imprecise
- 1014.3(n)(1) bars misrepresenting that "The provider is, or is affiliated with, any governmental entity." (n)(2) adds "formats, symbols, or logos that resemble" those of a government. 1026.24(i)(3) bars "Misrepresentations about government endorsement" in dwelling-secured ads. Both cover mortgages only, so loans and cards rest on UDAAP.
- **Use:** `MAP Rule, 12 CFR 1014.3(n); Reg Z, 12 CFR 1026.24(i)(3); UDAAP, 12 U.S.C. 5531 and 5536`

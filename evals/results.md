# Eval results (2026-12-04)

Pattern checks alone vs. pattern checks plus the AI first pass.

| Split | Checks | Precision | Recall | Clean ads with no flags |
|---|---|---|---|---|
| tune (16) | Pattern only | 100% | 76% | 4 of 4 |
| tune (16) | Pattern + AI | 85% | 100% | 4 of 4 |
| holdout (8) | Pattern only | 100% | 44% | 1 of 1 |
| holdout (8) | Pattern + AI | 67% | 89% | 1 of 1 |

## Per ad

| Ad | Split | Expected | Raised | Missed | False alarms | Note |
|---|---|---|---|---|---|---|
| T01 | tune | APR_LABEL, ACTUAL_TERMS, CLOSED_END_TRIGGER | ACTUAL_TERMS, APR_LABEL, CLOSED_END_TRIGGER |  |  |  |
| T02 | tune | (clean) | none |  |  |  |
| T03 | tune | INTRO_RATE | INTRO_RATE |  |  |  |
| T04 | tune | (clean) | none |  |  |  |
| T05 | tune | (clean) | none |  |  |  |
| T06 | tune | PREQUAL_AS_APPROVAL, NMLS_ID, EQUAL_HOUSING | PREQUAL_AS_APPROVAL, MISLEADING_IMPRESSION, NMLS_ID, EQUAL_HOUSING |  | MISLEADING_IMPRESSION |  |
| T07 | tune | PROHIBITED_CLAIM | MISLEADING_IMPRESSION, PROHIBITED_CLAIM |  | MISLEADING_IMPRESSION |  |
| T08 | tune | AFFILIATE_DISCLOSURE | AFFILIATE_DISCLOSURE |  |  |  |
| T09 | tune | CLOSED_END_TRIGGER | CLOSED_END_TRIGGER |  |  |  |
| T10 | tune | FALSE_URGENCY | FALSE_URGENCY |  |  |  |
| T11 | tune | GOVERNMENT_AFFILIATION | FAIR_LENDING, GOVERNMENT_AFFILIATION |  | FAIR_LENDING |  |
| T12 | tune | FAIR_LENDING | FAIR_LENDING |  |  |  |
| T13 | tune | SMS_OPT_OUT | SMS_OPT_OUT |  |  |  |
| T14 | tune | CREDIT_IMPACT | CREDIT_IMPACT |  |  |  |
| T15 | tune | (clean) | none |  |  |  |
| T16 | tune | PROHIBITED_CLAIM, REVIEW_MANIPULATION | PROHIBITED_CLAIM, REVIEW_MANIPULATION |  |  |  |
| H01 | holdout | ACTUAL_TERMS | ACTUAL_TERMS |  |  |  |
| H02 | holdout | INTRO_RATE, ACTUAL_TERMS | INTRO_RATE | ACTUAL_TERMS |  |  |
| H03 | holdout | PREQUAL_AS_APPROVAL | PREQUAL_AS_APPROVAL, MISLEADING_IMPRESSION |  | MISLEADING_IMPRESSION |  |
| H04 | holdout | (clean) | none |  |  |  |
| H05 | holdout | AFFILIATE_DISCLOSURE, PROHIBITED_CLAIM | MISLEADING_IMPRESSION, PROHIBITED_CLAIM, AFFILIATE_DISCLOSURE |  | MISLEADING_IMPRESSION |  |
| H06 | holdout | FAIR_LENDING | FAIR_LENDING |  |  |  |
| H07 | holdout | FALSE_URGENCY | FALSE_URGENCY, MISLEADING_IMPRESSION |  | MISLEADING_IMPRESSION |  |
| H08 | holdout | PROHIBITED_CLAIM | MISLEADING_IMPRESSION, PROHIBITED_CLAIM |  | MISLEADING_IMPRESSION |  |

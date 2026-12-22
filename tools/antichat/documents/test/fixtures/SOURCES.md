# docs/office — sources

Purpose: report.docx, budget.xlsx, deck.pptx, notes.csv, legacy.doc (docs/research/10-architecture/environment.md §4).

Status: empty at M0.T01; filled, with origin, licence and method per file, by the task that first needs it.
Rule: no real personal data; no sexual content of any kind (private calibration fixtures live only under `private/` on the runner, never in this repo).

## Files
| File | Made by | Licence |
|---|---|---|
| `report.docx`, `budget.xlsx`, `deck.pptx`, `notes.csv` | `tools/fixtures/make-office.py` (python-docx 1.2.0, openpyxl 3.1.5, python-pptx 1.0.2; seed 20261104; invented text; fixed core-property and zip timestamps, byte-identical reruns) | CC0 |

`legacy.doc` is not made yet (M6.T01 creates it).
| `legacy.doc` | `tools/fixtures/make-intake.py` (seed 20261105; invented text): an OLE2 compound-file header + a directory sector naming `WordDocument` (no Workbook stream → `upload.unsupported`, M6.T01) | CC0 |
| `legacy.xls` | `tools/fixtures/make-styled-office.py --xls` (xlwt 1.3.0, BIFF8; seed 20261107; invented values): 2 sheets, 500 data rows (Orders 450: id, date, name, amount, bool, date-time; Staff 50: name, date, salary). M6.T07 (A-M6-10) | CC0 |
| `budget-20k.xlsx` | `tools/fixtures/make-styled-office.py --budget20k` (openpyxl 3.1.5; seed 20261108; fixed core properties and zip times): 3 sheets, 20,036 data rows (Transactions 20,000; Monthly 24; Categories 12) with date, number, text and bool columns. M6.T07/T08 (`budget.xlsx` keeps its small M4.T10/M6.T01 shape) | CC0 |
| `sheet-qa-50.jsonl` | `tools/fixtures/make-sheet-qa.py` (stdlib + openpyxl 3.1.5; deterministic): 50 sum/avg/group/filter/top-n questions over `budget-20k.xlsx` + `notes.csv`, gold numbers rounded as each question asks. M6.T08 AT-272 / AT-274 | CC0 |
| `edit-inplace/{sales.xlsx, memo.docx, pitch.pptx}` + `edit-inplace/edit-inplace.jsonl` | `tools/fixtures/make-styled-office.py --edit-inplace` (openpyxl 3.1.5, python-docx 1.2.0, python-pptx 1.0.2; seed 20261127; invented text; fixed core properties and zip times, byte-identical reruns): styled originals (XLSX header font/fill/border, number formats, widths, freeze panes, merged Notes sheet; DOCX Title/Heading/Normal + custom "Callout" style, margins, header; PPTX three slides on two layouts) and the 9 edit instructions with their change checks and untouched ranges (`tools/at/office-style-diff.py`). M6.T20 AT-276 | CC0 |
| `edit-inplace/holdout/{inventory.xlsx, letter.docx, roadmap.pptx}` + `holdout.jsonl` | `tools/fixtures/make-styled-office.py --edit-inplace` (seed 20261128; invented text; same pins and fixed times): the held-out set for AT-276 harness changes (5 instructions; never tuned on) | CC0 |
| `edit-inplace/holdout2/*` + `holdout2.jsonl` | `tools/fixtures/make-styled-office.py --edit-inplace` (copies of the styled originals; 5 new instructions): second held-out set, created after the first held-out set's traces informed the operation aliases | CC0 |
| `edit-inplace/holdout3/*` + `holdout3.jsonl` | `tools/fixtures/make-styled-office.py --edit-inplace` (copies; 5 new instructions): third held-out set, written before AT-276 attempt 7 and not looked at before it | CC0 |
| `edit-inplace/holdout4/*` + `holdout4.jsonl` | `tools/fixtures/make-styled-office.py --edit-inplace` (copies; 5 new instructions): fourth held-out set for the repeated AT-276 runs; no harness change is based on it | CC0 |

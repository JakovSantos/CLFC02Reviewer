# CLF-C02 Practice Exams

A simple static web app with 12 practice sets (65 questions each) for the AWS Certified Cloud Practitioner (CLF-C02) exam.

## Modes
- **Review mode**: choose an answer, submit, and see the correct answer with an explanation. Not graded, but it tracks what you got right and wrong.
- **Timed exam**: 65 questions in 90 minutes with an estimated scaled score (pass mark 700) and a per-domain breakdown.
- **Flashcards**: flip between each question and its answer.
- **Interactive reviewer**: a 38-page flipbook with the complete reviewer, comparison guide, and 60-item mock exam. You can highlight or bold text, tick mock exam answers, follow the contents and answer-key links, and print it. **Download PDF** gives a small, interactive PDF (bookmarks, clickable contents and answer links, tickable mock exam answers) that includes your highlights, bold marks, and ticked answers. Your marks are saved in your browser.

## Run locally
Open `index.html` in a browser. No build step is needed. The Download PDF button needs a web server (for example `python3 -m http.server`) or the hosted site.

## Deploy
Push to GitHub, then import the repo in Vercel. Use the "Other" framework preset with no build command and no output directory.

## Credits
Font: Inter (SIL Open Font License, see `fonts/Inter-LICENSE.txt`). PDF generation: pdf-lib and @pdf-lib/fontkit (MIT).

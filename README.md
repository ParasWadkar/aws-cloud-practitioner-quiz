# AWS Cloud Practitioner — Exam Trainer

A static, no-build quiz web app covering all 11 sessions of the CSE3015 / AWS Academy Cloud Foundations syllabus (208 questions, with an explanation for every option, not just the correct one).

## Run it locally first (optional)

```
cd aws-cloud-practitioner-quiz
python -m http.server 8080
```

Then open http://127.0.0.1:8080 in a browser. (Plain `file://` won't work — the question bank is loaded as a script file, which browsers block from `file://` pages.)

## Deploy to Vercel

1. Push this folder to a GitHub repo (or just this `aws-cloud-practitioner-quiz` folder as its own repo).
2. Go to https://vercel.com/new and import the repo.
3. Framework preset: **Other** (it's plain static HTML/CSS/JS — no build command, no output directory needed).
4. Click Deploy.

That's it — Vercel serves `index.html` directly with zero configuration.

## Features

- Study Mode (instant feedback + explanations) and Exam Mode (feedback only at the end)
- Practice by session (1–11) or all 208 questions mixed
- Progress (answered/correct/wrong/flagged) saved in your browser via localStorage — persists between visits on the same device
- "Practice Wrong & Flagged" to drill weak spots
- Desktop: keyboard shortcuts (1–4/A–D select, Enter/Space next, ←/→ navigate, F flag, E expand explanations), question palette sidebar
- Mobile: full-width tap targets, sticky bottom action bar, swipe between answered questions, bottom-sheet question navigator
- Right-click (desktop) or long-press (mobile) an option to strike it out while eliminating choices

## Updating the question bank

All questions live in `js/questions.js` as a single `QUESTIONS` array. Each entry:

```js
{ id, session, q, options: [4 strings], correct: [indices], explain: [4 strings, one per option] }
```

# Vault format

Brain UI looks for a few plain Markdown patterns. A line that doesn't match is still shown on its own page and found by search. It just won't appear in the lists.

Wherever a line has parts, separate them with an em dash (` — `) or two hyphens (` -- `). Dates are `2027-03-09` or `09/03/2027`, day first. When Brain UI writes a date, it copies the style already used in your `decisions.md`.

## Decisions: `decisions.md`

```markdown
- 2027-01-13 — [[cargo-bike]] — Buy one bike, not two — Tomas can ride both rounds
- 2027-01-06 — wholesale — Drop the hotel (reverses 2026-10-02) — four late payments
```

Date, topic, what you decided, why. All four are needed. If the topic is a link, the decision is filed under that card. `reverses <date>` adds a tag.

## Open questions: any project, person or note

```markdown
- [ ] DECIDE: Oak stairs or painted pine?
```

When you answer it, the line becomes:

```markdown
- [x] DECIDE: Oak stairs or painted pine? — answered 2027-01-15: Pine
```

and a dated entry goes to the top of the list in `decisions.md`.

## Projects: `projects/*.md`

```markdown
---
status: building
tags: [delivery, bakery]
updated: 2027-01-15
---
# Cargo bike round

## What it is
One or two lines, used as the summary on the board.

## Next steps
- ⚠️ Pay the deposit by 2027-01-18
- Print 200 door cards
```

- `status` is one of `live`, `building`, `planning`, `idea`, `paused` or `dead`. A project with any other status, or none, won't be on the board.
- A next step counts as urgent if it contains ⚠️, *urgent*, *overdue*, *now* or *today*.
- A future date in a next step goes on the calendar if the project is `live`, `building` or `planning`.
- Projects marked `dead` are left out of the to-do list.

## Open loops: `projects/open-loops.md`

```markdown
## Waiting on others
- [ ] 2027-01-12 — [[Priya Nair]] — insurance quote [BIKE-7]
```

The date is when the wait began, and the page shows how old it is. An issue key in square brackets at the end is optional.

## People: `people/*.md`

```markdown
---
relationship: supplier
keep_in_touch: 45
---
# Hartley Mill

**Who:** Flour. Delivered on Wednesdays.

## Log
- 2027-01-04 — Sent back the first draft of the contract.
```

- `relationship` groups people on the People tab. Use any word you like.
- The newest dated line that isn't in the future counts as the last contact.
- `keep_in_touch` is a number of days. Without it, nobody nags you.
- For a branch or a site, add `kind: branch` and `parent: "[[Hartley Mill]]"`.

## Areas: `CLAUDE.md`

```markdown
## Project index
### The bakery
- [[projects/cargo-bike|Cargo bike round]] — bread to doorsteps
### Home
- [[projects/attic|Attic conversion]] — a room
```

The `###` headings under `## Project index` become the areas on the Projects and Decisions tabs. Use the full `projects/…` path here.

## Learnings: `LEARNINGS.md`

```markdown
- [cargo-bike] A rider going uphill can carry 28 loaves.
```

## Links

`[[Name]]` finds `projects/Name.md`, `people/Name.md` or `notes/Name.md`. If two folders have a file with that name, use the full path. Brain UI won't guess between them.

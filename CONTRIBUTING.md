# Contributing

Bug reports and small pull requests are welcome. For anything larger, open an issue first so nobody wastes an evening.

- **No dependencies**, at run time or in development. Node's built-in modules only.
- Node runs the TypeScript directly, so use only syntax it can strip: no enums, no parameter properties, and `.ts` in import paths.
- **New kinds of write need a very good reason.** The app makes two kinds of edit, and that's a feature.
- Run `npm test` and paste the output into the pull request. A bug fix comes with a test that fails without it.
- Check the page with `npm run demo`. Never use a real vault in a test, an issue or a screenshot.

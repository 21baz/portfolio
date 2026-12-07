# Portfolio

The public site runs on [GitHub Pages](https://21baz.github.io/portfolio/). Project cards are stored in `assets/projects.json`, in display order. Any screenshot goes in `assets/img/`.

## Add a project

1. In a local copy of this repository, run `node tools/add-project.mjs`.
2. Open [the project editor](http://127.0.0.1:8765/add-project). Enter the title and summary, add any technologies and links, and choose a screenshot if available.
3. Review the card and choose **Save project**. Use **Preview local portfolio** to check the full page.
4. Commit `assets/projects.json` and any new screenshot, then push to GitHub. GitHub Pages publishes the changes from `main`.

The editor requires Node.js and runs locally. It appends a card to the list and saves the screenshot as WebP. To reorder or edit existing cards, change `assets/projects.json` in GitHub or a text editor.

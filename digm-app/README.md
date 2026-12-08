# DIGM Activity Manager

The browser edition of the event workflow from the team’s Java desktop project. Each workspace starts with two sample events. Create a workspace and enrol with a time-based authenticator to manage its programme, then invite other roles to try their permissions.

Run with Node.js 24.

```sh
npm ci
npm test
npm start
```

Open <http://127.0.0.1:8782>. The local server uses JSON files in `data/`. The hosted version uses Netlify Functions and Netlify Blobs, with conditional writes to protect against concurrent edits. Both runtimes use the same API and the same server-side authorization checks.

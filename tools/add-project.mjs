import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const host = '127.0.0.1';
const port = 8765;
const origin = `http://${host}:${port}`;
const root = new URL('../', import.meta.url);
const projectsFile = new URL('assets/projects.json', root);
const maxImageBytes = 750_000;
const maxBodyBytes = 1_010_000;
const contentTypes = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', json: 'application/json',
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp'
};

function send(response, status, message) {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(message);
}

function saveProject(input) {
  const title = String(input.title ?? '').trim();
  const description = String(input.description ?? '').trim();
  const technologies = String(input.technologies ?? '').split(',').map(value => value.trim()).filter(Boolean);
  if (!title || title.length > 70 || !description || description.length > 240) {
    throw new TypeError('Enter a title up to 70 characters and a description up to 240 characters.');
  }
  if (technologies.length > 8 || technologies.some(value => value.length > 30)) {
    throw new TypeError('Enter up to eight technologies, each up to 30 characters.');
  }

  const project = { title, description, technologies };
  for (const key of ['demo', 'code']) {
    const value = String(input[key] ?? '').trim();
    if (!value) continue;

    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new TypeError('Demo and code links must be public HTTP or HTTPS links.');
    }
    project[key] = url.href;
  }

  const projects = JSON.parse(readFileSync(projectsFile, 'utf8'));
  if (projects.some(entry => entry.title.toLowerCase() === title.toLowerCase())) {
    throw new TypeError('A project with this title already exists.');
  }

  let imageFile;
  if (input.image) {
    const image = Buffer.from(input.image, 'base64');
    if (image.length > maxImageBytes ||
        image.toString('ascii', 0, 4) !== 'RIFF' ||
        image.toString('ascii', 8, 12) !== 'WEBP') {
      throw new TypeError('Choose a valid screenshot under 750 KB after compression.');
    }

    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    project.image = `assets/img/${slug}-${randomUUID().slice(0, 8)}.webp`;
    imageFile = new URL(project.image, root);
    writeFileSync(imageFile, image, { flag: 'wx' });
  }

  const temporaryFile = new URL(`assets/.projects-${randomUUID()}.tmp`, root);
  try {
    writeFileSync(temporaryFile, JSON.stringify([...projects, project], null, 2) + '\n', { flag: 'wx' });
    renameSync(temporaryFile, projectsFile);
  } catch (error) {
    if (imageFile) unlinkSync(imageFile);
    try { unlinkSync(temporaryFile); } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') console.error(cleanupError);
    }
    throw error;
  }
}

createServer(async (request, response) => {
  if (request.headers.host !== `${host}:${port}`) {
    return send(response, 403, 'Open the editor at its localhost address.');
  }

  const route = new URL(request.url, origin).pathname;
  if (request.method === 'POST' && route === '/projects') {
    if (request.headers.origin !== origin || request.headers['content-type'] !== 'application/json') {
      return send(response, 403, 'Use the local project editor to save a project.');
    }

    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > maxBodyBytes) return send(response, 413, 'The screenshot is too large.');
        chunks.push(chunk);
      }

      saveProject(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      return send(response, 201, 'Project saved in your local portfolio.');
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof TypeError) {
        return send(response, 400, error.code === 'ERR_INVALID_URL' ? 'Enter a complete link, starting with https://.' : error.message);
      }
      console.error(error);
      return send(response, 500, 'The project could not be saved.');
    }
  }

  if (request.method !== 'GET') return send(response, 405, 'Method not allowed.');

  const path = { '/': 'index.html', '/add-project': 'tools/project-editor.html', '/check-in/': 'check-in/index.html' }[route] ?? route.slice(1);
  if (!/^((?:index|ironring|digm|liquid-chrome)\.html|tools\/project-editor\.js|check-in\/(?:index\.html|check-in\.css|check-in\.mjs|demo\.mjs|sw\.js)|assets\/[\w-]+\.(css|js|json)|assets\/img\/[\w-]+\.(jpg|png|webp))$/.test(path)
      && path !== 'tools/project-editor.html') {
    return send(response, 404, 'Page not found.');
  }

  try {
    const content = readFileSync(new URL(path, root));
    response.writeHead(200, {
      'Content-Type': contentTypes[path.split('.').at(-1)],
      'Cache-Control': 'no-store'
    });
    response.end(content);
  } catch {
    send(response, 404, 'Page not found.');
  }
}).listen(port, host, () => console.log(`Add a project at ${origin}/add-project`));

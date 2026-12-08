export function projectLink(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function localProjectLink(value) {
  if (typeof value !== 'string' || !/^\.\/[a-z0-9-]+(?:\.html|\/)$/.test(value)) return null;
  return new URL(value, document.baseURI).href;
}

export function createProjectCard(project) {
  const card = document.createElement('article');
  card.className = 'project-card';
  const caseLink = localProjectLink(project.caseStudy);
  if (caseLink) card.classList.add('featured-project');

  if (project.image) {
    const image = document.createElement('img');
    image.className = 'bg';
    image.src = project.image;
    image.alt = '';
    image.loading = caseLink ? 'eager' : 'lazy';
    image.decoding = 'async';
    card.append(image);
  }

  const meta = document.createElement('div');
  meta.className = 'meta';

  const title = document.createElement('h3');
  title.textContent = project.title;
  if (project.status) {
    const status = document.createElement('p');
    status.className = 'project-status';
    status.textContent = project.status;
    meta.append(status);
  }
  meta.append(title);

  if (project.description) {
    const description = document.createElement('p');
    description.className = 'sub';
    description.textContent = project.description;
    meta.append(description);
  }

  if (project.technologies?.length) {
    const technologies = document.createElement('p');
    technologies.className = 'project-technologies';
    technologies.textContent = project.technologies.join(' · ');
    meta.append(technologies);
  }

  const links = document.createElement('div');
  links.className = 'project-links';

  const destinations = [
    [caseLink, 'Read case study', false],
    [localProjectLink(project.preview), project.previewLabel ?? 'Open project', false],
    [projectLink(project.demo), project.demoLabel ?? 'Open project', true],
    [projectLink(project.code), project.codeLabel ?? 'Source code', true]
  ];
  for (const [href, label, external] of destinations) {
    if (!href) continue;

    const link = document.createElement('a');
    link.className = 'pill-link';
    link.href = href;
    if (external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = label;
    link.setAttribute('aria-label', `${label} for ${project.title}`);
    links.append(link);
  }

  if (links.childElementCount) meta.append(links);
  card.append(meta);
  return card;
}

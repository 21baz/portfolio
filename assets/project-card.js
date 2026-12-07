export function projectLink(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function createProjectCard(project) {
  const card = document.createElement('article');
  card.className = 'project-card';

  if (project.image) {
    const image = document.createElement('img');
    image.className = 'bg';
    image.src = project.image;
    image.alt = '';
    image.loading = 'lazy';
    card.append(image);
  }

  const meta = document.createElement('div');
  meta.className = 'meta';

  const title = document.createElement('h3');
  title.textContent = project.title;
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

  for (const [value, label] of [[project.demo, 'Live demo'], [project.code, 'Code']]) {
    const href = projectLink(value);
    if (!href) continue;

    const link = document.createElement('a');
    link.className = 'pill-link';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    link.setAttribute('aria-label', `${label} for ${project.title}`);
    links.append(link);
  }

  if (links.childElementCount) meta.append(links);
  card.append(meta);
  return card;
}

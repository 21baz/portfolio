import { createProjectCard } from './project-card.js';

const grid = document.getElementById('projectGrid');

async function loadProjects() {
  try {
    const response = await fetch(new URL('./projects.json', import.meta.url));
    if (!response.ok) return;

    const projects = await response.json();
    const cards = projects.map(createProjectCard);
    if (cards.length) grid.replaceChildren(...cards);
  } catch (error) {
    console.error('Could not load the project catalogue', error);
  }
}

loadProjects();

import { createProjectCard } from './project-card.js?v=experiments';

const grid = document.getElementById('projectGrid');
const experiments = document.getElementById('experiments');
const experimentGrid = document.getElementById('experimentGrid');

async function loadProjects() {
  try {
    const response = await fetch(new URL('./projects.json', import.meta.url), { cache: 'no-cache' });
    if (!response.ok) return;

    const projects = await response.json();
    const featuredCards = [];
    const experimentCards = [];
    for (const project of projects) {
      const cards = project.collection === 'experiments' ? experimentCards : featuredCards;
      cards.push(createProjectCard(project));
    }
    if (featuredCards.length) grid.replaceChildren(...featuredCards);
    experimentGrid.replaceChildren(...experimentCards);
    experiments.hidden = experimentCards.length === 0;
    if (!experiments.hidden && location.hash === '#experiments') experiments.scrollIntoView();
  } catch (error) {
    console.error('Could not load the project catalogue', error);
  }
}

loadProjects();

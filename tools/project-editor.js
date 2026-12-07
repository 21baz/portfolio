import { createProjectCard } from '../assets/project-card.js';

const form = document.querySelector('form');
const { image: screenshot } = form.elements;
const status = document.querySelector('#status');
const preview = document.querySelector('#preview');
const submit = form.querySelector('button');
let previewImage;

function updatePreview() {
  const data = new FormData(form);
  const project = Object.fromEntries(data);
  project.title = project.title.trim() || 'Project title';
  project.description = project.description.trim();
  project.technologies = project.technologies.split(',').map(value => value.trim()).filter(Boolean);
  project.image = previewImage;
  preview.replaceChildren(createProjectCard(project));
}

function updateImage() {
  if (previewImage) URL.revokeObjectURL(previewImage);
  const file = screenshot.files[0];
  previewImage = file ? URL.createObjectURL(file) : undefined;
}

async function encodeScreenshot(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/webp', .82);
    if (!data.startsWith('data:image/webp;base64,')) throw new Error('Use a browser that supports WebP image export.');
    return data.split(',')[1];
  } finally {
    bitmap.close();
  }
}

form.addEventListener('input', event => {
  if (event.target === screenshot) updateImage();
  updatePreview();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = 'Saving…';
  const project = Object.fromEntries(new FormData(form));

  try {
    project.image = project.image.size ? await encodeScreenshot(project.image) : null;
    const result = await fetch('/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(project)
    });
    const message = await result.text();
    if (!result.ok) throw new Error(message);

    form.reset();
    updateImage();
    updatePreview();
    status.textContent = message;
  } catch (error) {
    status.textContent = error.message || 'The project could not be saved.';
  } finally {
    submit.disabled = false;
  }
});

updatePreview();

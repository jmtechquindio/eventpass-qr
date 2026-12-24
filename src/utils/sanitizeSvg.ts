const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
]);

export function sanitizeSvgContent(rawSvg: string): string {
  // Strip dangerous tags and event handlers from SVG to prevent XSS
  let clean = rawSvg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, '');

  if (!clean.includes('<svg')) {
    throw new Error('El archivo SVG no contiene un elemento raíz <svg> válido.');
  }
  return clean;
}

export async function validateAndPrepareImageUpload(
  file: File,
  maxBytes = 2 * 1024 * 1024
): Promise<{ fileToUpload: File | Blob; contentType: string; extension: string }> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Formato no permitido. Usa PNG, JPG, WEBP o SVG.');
  }
  if (file.size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`El archivo supera el tamaño máximo permitido (${mb} MB).`);
  }

  if (file.type === 'image/svg+xml') {
    const text = await file.text();
    const sanitized = sanitizeSvgContent(text);
    const blob = new Blob([sanitized], { type: 'image/svg+xml' });
    return { fileToUpload: blob, contentType: 'image/svg+xml', extension: 'svg' };
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  return { fileToUpload: file, contentType: file.type, extension: ext };
}

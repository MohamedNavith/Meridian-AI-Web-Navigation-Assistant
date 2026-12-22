import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync } from 'fflate';

const project = new URL('../', import.meta.url);
const output = new URL('_site/', project);
const demo = new URL('demo/', output);
await mkdir(demo, { recursive: true });

const index = await readFile(new URL('public/index.html', project), 'utf8');
await writeFile(new URL('index.html', output), index.replace('<html lang="en">', '<html lang="en" data-mode="hosted">'));
await Promise.all([
  cp(new URL('public/style.css', project), new URL('style.css', output)),
  cp(new URL('public/app.js', project), new URL('app.js', output)),
  cp(new URL('extension/engine.js', project), new URL('engine.js', output)),
  cp(new URL('extension/saved.js', project), new URL('saved.js', output)),
]);

for (const [source, destination] of [
  ['library.html', 'index.html'], ['borrowing.html', 'borrowing.html'],
  ['visit.html', 'visit.html'], ['membership.html', 'membership.html'],
]) {
  const html = await readFile(new URL(`fixtures/${source}`, project), 'utf8');
  const relativeLinks = html.replaceAll('href="/style.css"', 'href="../style.css"')
    .replace(/href="\/demo\/(borrowing|visit|membership)?"/g, (_, name) => `href="./${name ? `${name}.html` : ''}"`);
  await writeFile(new URL(destination, demo), relativeLinks);
}

await build({
  entryPoints: [fileURLToPath(new URL('hosted.mjs', project))],
  outfile: fileURLToPath(new URL('hosted.js', output)),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
});

const extension = new URL('extension/', project);
const files = {};
async function pack(directory, prefix) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const file = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    const name = prefix + entry.name;
    if (entry.isDirectory()) await pack(file, name + '/');
    else if (entry.isFile()) files[name] = await readFile(file);
  }
}
await pack(extension, 'extension/');
await writeFile(new URL('meridian-extension.zip', output), zipSync(files));
await writeFile(new URL('.nojekyll', output), '');

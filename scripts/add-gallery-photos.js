#!/usr/bin/env node
/**
 * Append more photos to an existing blog post's gallery.
 *
 *   node scripts/add-gallery-photos.js <slug> <srcDir>
 *   e.g. node scripts/add-gallery-photos.js glenns-jzx90-mkii ~/Downloads/glenn-batch-2
 *
 * What it does
 *  - Finds the photo folder from the post itself (public/cars/<folder>/NN.webp).
 *  - Converts every image in <srcDir> (jpg/jpeg/png/webp, sorted by file name) to WebP,
 *    max 1600px wide, quality 80, numbered after the highest existing NN.webp.
 *  - Inserts a matching .gallery-item block for each one into blog/<slug>.html
 *    (above the GALLERY-END marker, lazy-loaded).
 *  - Updates the lightbox counter ("1 / N") and, if index.html features this post,
 *    its "N Images" label.
 *
 * Needs sharp (npm install). Review with git diff, then commit.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const [slug, srcDir] = process.argv.slice(2);
if (!slug || !srcDir) {
    console.error('Usage: node scripts/add-gallery-photos.js <slug> <srcDir>');
    process.exit(1);
}

const root = path.join(__dirname, '..');
const postPath = path.join(root, 'blog', slug + '.html');
if (!fs.existsSync(postPath)) { console.error('No such post: ' + postPath); process.exit(1); }
let html = fs.readFileSync(postPath, 'utf8');

const folderMatch = html.match(/\.\.\/public\/cars\/([^/"]+)\/01\.webp/);
if (!folderMatch) { console.error('Could not find the photo folder in the post.'); process.exit(1); }
const folder = folderMatch[1];
const destDir = path.join(root, 'public', 'cars', folder);

const marker = '<!-- GALLERY-END';
const markerIdx = html.indexOf(marker);
if (markerIdx === -1) { console.error('GALLERY-END marker not found in the post.'); process.exit(1); }

const altMatch = html.match(/alt="([^"]*) - Image 1"/);
const altBase = altMatch ? altMatch[1] : slug;

const existing = fs.readdirSync(destDir)
    .map(f => f.match(/^(\d+)\.webp$/))
    .filter(Boolean)
    .map(m => parseInt(m[1], 10));
let next = Math.max(0, ...existing) + 1;

const sources = fs.readdirSync(srcDir)
    .filter(f => /\.(jpe?g|png|webp)$/i.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
if (!sources.length) { console.error('No images found in ' + srcDir); process.exit(1); }

(async () => {
    let items = '';
    for (const file of sources) {
        const name = String(next).padStart(2, '0');
        await sharp(path.join(srcDir, file))
            .rotate()
            .resize({ width: 1600, withoutEnlargement: true })
            .webp({ quality: 80 })
            .toFile(path.join(destDir, name + '.webp'));
        items += `                            <div class="gallery-item">
                                <img
                                    src="../public/cars/${folder}/${name}.webp"
                                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                                    alt="${altBase} - Image ${next}"
                                    loading="lazy"
                                    decoding="async">
                            </div>
`;
        console.log(file + ' -> ' + folder + '/' + name + '.webp');
        next++;
    }
    const total = next - 1;

    // insert above the marker line (keep its indentation)
    const lineStart = html.lastIndexOf('\n', markerIdx) + 1;
    html = html.slice(0, lineStart) + items + html.slice(lineStart);
    html = html.replace(/(<div id="lightbox-counter" class="lightbox-counter">)1 \/ \d+(<\/div>)/, '$11 / ' + total + '$2');
    fs.writeFileSync(postPath, html);

    // homepage "N Images" label (only if this post is the featured/latest one)
    const indexPath = path.join(root, 'index.html');
    let index = fs.readFileSync(indexPath, 'utf8');
    if (index.includes('blog/' + slug + '.html')) {
        index = index.replace(/<span>\d+ Images<\/span>/, '<span>' + total + ' Images</span>');
        fs.writeFileSync(indexPath, index);
    }
    console.log('Done. Gallery now has ' + total + ' photos. Review with git diff.');
})();

const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'img');
const exts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'];
const images = fs.readdirSync(dir)
  .filter(f => exts.includes(path.extname(f).toLowerCase()))
  .sort();

fs.writeFileSync(
  path.join(dir, 'manifest.json'),
  JSON.stringify({ note: '新增图片后运行 node tools/build-manifest.js', images }, null, 2) + '\n'
);
console.log('images:', images.length);

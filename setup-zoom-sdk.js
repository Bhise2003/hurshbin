/**
 * setup-zoom-sdk.js — Run once: node setup-zoom-sdk.js
 * Copies Zoom SDK from node_modules into public/zoom-sdk/
 */
const fs   = require('fs');
const path = require('path');

const NM   = path.join(__dirname, 'node_modules', '@zoom', 'meetingsdk');
const DEST = path.join(__dirname, 'public', 'zoom-sdk');

if (!fs.existsSync(NM)) {
  console.error('❌ @zoom/meetingsdk not found. Run: npm install');
  process.exit(1);
}

function cp(src, dst) {
  if (!fs.existsSync(src)) { console.warn('  ⚠ skipping:', path.basename(src)); return; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  console.log('  ✅', path.relative(__dirname, dst), '(' + Math.round(fs.statSync(dst).size/1024) + ' KB)');
}

function cpDir(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  fs.readdirSync(src).forEach(f => {
    const s = path.join(src, f), d = path.join(dst, f);
    fs.statSync(s).isDirectory() ? cpDir(s, d) : cp(s, d);
  });
}

console.log('\n🔧 Setting up Zoom SDK...\n');

// Main embedded UMD bundle
cp(path.join(NM,'dist','zoomus-websdk-embedded.umd.min.js'), path.join(DEST,'zoomus-websdk-embedded.umd.min.js'));

// CSS
cp(path.join(NM,'dist','css','bootstrap.css'),    path.join(DEST,'css','bootstrap.css'));
cp(path.join(NM,'dist','css','react-select.css'), path.join(DEST,'css','react-select.css'));

// Runtime assets (audio/video/wasm files needed during meeting)
console.log('\n  Copying runtime assets...');
cpDir(path.join(NM,'dist','lib','av'),    path.join(DEST,'lib','av'));
cpDir(path.join(NM,'dist','lib','audio'), path.join(DEST,'lib','audio'));
cpDir(path.join(NM,'dist','lib','lang'),  path.join(DEST,'lib','lang'));
cpDir(path.join(NM,'dist','lib','image'), path.join(DEST,'lib','image'));
cp(path.join(NM,'dist','lib','webim.min.js'), path.join(DEST,'lib','webim.min.js'));

// UI chunk files
console.log('\n  Copying UI chunks...');
cpDir(path.join(NM,'dist','ui'), path.join(DEST,'ui'));

console.log('\n✅ Done! Run: npm start\n');

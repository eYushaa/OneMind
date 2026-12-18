// Generates the Tauri icon set without any third-party image dependency.
// Produces: 32x32.png, 128x128.png, 128x128@2x.png, icon.png (512), icon.ico (multi-size PNG ICO).
// Run with: npm run icons
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const iconsDir = resolve(root, "src-tauri", "icons");
mkdirSync(iconsDir, { recursive: true });

function crc32(buf) {
    let c;
    const table = [];
    for (let n = 0; n < 256; n++) {
        c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
}

// OneMind A, in the same 100-unit coordinates as docs/logo-concepts/a.svg.
// Rasterise round strokes into a supersampled mask. The two ends of the O
// deliberately stay apart, including at small taskbar sizes.
function renderRGBA(size) {
    const samples = size <= 64 ? 8 : 4;
    const side = size * samples;
    const scale = side / 100;
    const mask = new Uint8Array(side * side);
    const radius = 3.75 * scale;
    function line(ax, ay, bx, by) {
        const x0 = ax*scale, y0 = ay*scale, x1 = bx*scale, y1 = by*scale;
        const dx = x1-x0, dy = y1-y0;
        const length2 = dx*dx + dy*dy || 1;
        const left = Math.floor(Math.min(x0,x1)-radius);
        const right = Math.ceil(Math.max(x0,x1)+radius);
        const top = Math.floor(Math.min(y0,y1)-radius);
        const bottom = Math.ceil(Math.max(y0,y1)+radius);
        for (let y=top; y<bottom; y++) for (let x=left; x<right; x++) {
            const u = x+.5-x0, v = y+.5-y0;
            const t = Math.max(0, Math.min(1, (u*dx+v*dy)/length2));
            if ((u-t*dx)**2+(v-t*dy)**2 <= radius**2) mask[y*side+x] = 1;
        }
    }
    function curve(ax,ay,bx,by,cx,cy,dx,dy) {
        let x=ax, y=ay;
        for (let i=1; i<=48; i++) {
            const t=i/48, s=1-t;
            const nextX=s**3*ax+3*s*s*t*bx+3*s*t*t*cx+t**3*dx;
            const nextY=s**3*ay+3*s*s*t*by+3*s*t*t*cy+t**3*dy;
            line(x,y,nextX,nextY);
            x=nextX;
            y=nextY;
        }
    }
    function bend(ax,ay,bx,by,cx,cy) {
        curve(ax,ay,(ax+2*bx)/3,(ay+2*by)/3,(cx+2*bx)/3,(cy+2*by)/3,cx,cy);
    }
    curve(22,75,9,65,11,37,24,26);
    curve(24,26,36,15,69,13,81,28);
    curve(81,28,92,43,88,66,76,76);
    curve(76,76,66,85,42,87,32,81);
    line(22,75,33,39);
    bend(33,39,35,33,39,39);
    line(39,39,49,55);
    bend(49,55,51,58,53,54);
    line(53,54,64,35);
    bend(64,35,67,30,68,37);
    line(68,37,76,76);

    const px = Buffer.alloc(size * size * 4);
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
        let hits=0, ink=0;
        for (let j=0; j<samples; j++) for (let i=0; i<samples; i++) {
            const sx=x*samples+i, sy=y*samples+j;
            const u=Math.max(0,Math.abs((sx+.5)/scale-50)-23);
            const v=Math.max(0,Math.abs((sy+.5)/scale-50)-23);
            if (u*u+v*v > 27*27) continue;
            hits++;
            ink+=mask[sy*side+sx];
        }
        if (!hits) continue;
        const g=Math.min(1, (.8*(x+.5)+y+.5)/(size*1.64));
        const bg=[84-59*g,57-36*g,148-107*g];
        const color=[250,242,255].map((c,k)=> Math.round((ink*c+(hits-ink)*bg[k])/hits));
        px.set([...color, Math.round(255*hits/samples**2)], (y*size+x)*4);
    }
    return px;
}

function png(size) {
    const raw = renderRGBA(size);
    const stride = size * 4;
    const rows = Buffer.alloc((stride + 1) * size);
    for (let y = 0; y < size; y++) {
        rows[y * (stride + 1)] = 0; // filter: none
        raw.copy(rows, y * (stride + 1) + 1, y * stride, y * stride + stride);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(rows, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

function ico(sizes) {
    const images = sizes.map((s) => ({ size: s, data: png(s) }));
    const header = Buffer.alloc(6);
    header.writeUInt16LE(0, 0); // reserved
    header.writeUInt16LE(1, 2); // type: icon
    header.writeUInt16LE(images.length, 4);
    const entries = Buffer.alloc(16 * images.length);
    let offset = 6 + 16 * images.length;
    const blobs = [];
    images.forEach((img, i) => {
        const e = i * 16;
        entries[e] = img.size >= 256 ? 0 : img.size;
        entries[e + 1] = img.size >= 256 ? 0 : img.size;
        entries[e + 2] = 0; // palette
        entries[e + 3] = 0; // reserved
        entries.writeUInt16LE(1, e + 4); // color planes
        entries.writeUInt16LE(32, e + 6); // bpp
        entries.writeUInt32LE(img.data.length, e + 8);
        entries.writeUInt32LE(offset, e + 12);
        offset += img.data.length;
        blobs.push(img.data);
    });
    return Buffer.concat([header, entries, ...blobs]);
}

writeFileSync(resolve(root, "src", "onemind.png"), png(128));
const targets = [
    ["32x32.png", png(32)],
    ["128x128.png", png(128)],
    ["128x128@2x.png", png(256)],
    ["icon.png", png(512)],
    ["icon.ico", ico([16, 32, 48, 64, 128, 256])],
];

for (const [name, data] of targets) {
    writeFileSync(resolve(iconsDir, name), data);
    console.log(`wrote src-tauri/icons/${name} (${data.length} bytes)`);
}

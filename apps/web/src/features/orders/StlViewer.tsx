import React, { useEffect, useRef, useState } from 'react';
import { Box, RotateCcw } from 'lucide-react';

interface Tri {
  v: [number, number, number][];
  n: [number, number, number];
}

function parseStl(buffer: ArrayBuffer): Tri[] {
  const view = new DataView(buffer);
  const tris: Tri[] = [];
  if (buffer.byteLength >= 84) {
    const count = view.getUint32(80, true);
    if (84 + count * 50 === buffer.byteLength && count > 0 && count < 400000) {
      // Binary STL
      const step = Math.max(1, Math.floor(count / 8000));
      for (let i = 0; i < count; i += step) {
        const off = 84 + i * 50;
        const n: [number, number, number] = [
          view.getFloat32(off, true),
          view.getFloat32(off + 4, true),
          view.getFloat32(off + 8, true),
        ];
        const v1: [number, number, number] = [
          view.getFloat32(off + 12, true),
          view.getFloat32(off + 16, true),
          view.getFloat32(off + 20, true),
        ];
        const v2: [number, number, number] = [
          view.getFloat32(off + 24, true),
          view.getFloat32(off + 28, true),
          view.getFloat32(off + 32, true),
        ];
        const v3: [number, number, number] = [
          view.getFloat32(off + 36, true),
          view.getFloat32(off + 40, true),
          view.getFloat32(off + 44, true),
        ];
        tris.push({ n, v: [v1, v2, v3] });
      }
      return tris;
    }
  }

  // ASCII STL fallback
  const text = new TextDecoder().decode(buffer);
  const vertexRegex = /vertex\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s+([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)/g;
  const verts: [number, number, number][] = [];
  let m: RegExpExecArray | null;
  while ((m = vertexRegex.exec(text)) !== null) {
    verts.push([Number(m[1]), Number(m[2]), Number(m[3])]);
    if (verts.length === 3) {
      tris.push({ n: [0, 0, 1], v: [verts[0], verts[1], verts[2]] });
      verts.length = 0;
    }
  }
  return tris;
}

export const StlViewer: React.FC<{ url: string; fileName: string }> = ({ url, fileName }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tris, setTris] = useState<Tri[]>([]);
  const [rot, setRot] = useState({ x: 0.45, y: 0.65, zoom: 1 });
  const [error, setError] = useState<string | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    let alive = true;
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((buf) => {
        if (!alive) return;
        const parsed = parseStl(buf);
        if (parsed.length === 0) setError('STL-модель порожня або не підтримується');
        else setTris(parsed);
      })
      .catch(() => {
        if (alive) setError('Не вдалося завантажити 3D STL файл');
      });
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || tris.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Normalize bounding box
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const t of tris) {
      for (const [x, y, z] of t.v) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      }
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const maxDim = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1);
    const scale = (Math.min(canvas.width, canvas.height) * 0.72 * rot.zoom) / maxDim;

    const cosX = Math.cos(rot.x), sinX = Math.sin(rot.x);
    const cosY = Math.cos(rot.y), sinY = Math.sin(rot.y);

    const project = ([x, y, z]: [number, number, number]) => {
      const px = x - cx, py = y - cy, pz = z - cz;
      const rx = px * cosY + pz * sinY;
      const rz1 = -px * sinY + pz * cosY;
      const ry = py * cosX - rz1 * sinX;
      const rz = py * sinX + rz1 * cosX;
      return { x: canvas.width / 2 + rx * scale, y: canvas.height / 2 - ry * scale, z: rz };
    };

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const projected = tris.map((t) => {
      const p1 = project(t.v[0]);
      const p2 = project(t.v[1]);
      const p3 = project(t.v[2]);
      const ux = p2.x - p1.x, uy = p2.y - p1.y, uz = p2.z - p1.z;
      const vx = p3.x - p1.x, vy = p3.y - p1.y, vz = p3.z - p1.z;
      const nz = ux * vy - uy * vx;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const len = Math.hypot(nx, ny, nz) || 1;
      const light = Math.max(0.22, Math.min(1, Math.abs(nz / len) * 0.85 + 0.15));
      return { p1, p2, p3, depth: (p1.z + p2.z + p3.z) / 3, light };
    });

    projected.sort((a, b) => a.depth - b.depth);

    for (const tri of projected) {
      const shade = Math.round(tri.light * 215 + 25);
      ctx.beginPath();
      ctx.moveTo(tri.p1.x, tri.p1.y);
      ctx.lineTo(tri.p2.x, tri.p2.y);
      ctx.lineTo(tri.p3.x, tri.p3.y);
      ctx.closePath();
      ctx.fillStyle = `rgb(${Math.round(shade * 0.72)}, ${Math.round(shade * 0.94)}, ${Math.round(shade * 0.92)})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  }, [tris, rot]);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
      <div className="px-3 py-2 bg-slate-900 flex items-center justify-between text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5 font-medium truncate">
          <Box className="w-3.5 h-3.5 text-teal-400" /> 3D STL: {fileName}
        </span>
        <button
          type="button"
          onClick={() => setRot({ x: 0.45, y: 0.65, zoom: 1 })}
          className="text-[11px] text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" /> Скинути
        </button>
      </div>
      {error ? (
        <div className="p-6 text-center text-xs text-rose-400">{error}</div>
      ) : (
        <canvas
          ref={canvasRef}
          width={520}
          height={260}
          onMouseDown={(e) => {
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
          }}
          onMouseMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current = { active: true, x: e.clientX, y: e.clientY };
            setRot((r) => ({ ...r, y: r.y + dx * 0.01, x: r.x + dy * 0.01 }));
          }}
          onMouseUp={() => {
            dragRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragRef.current.active = false;
          }}
          onWheel={(e) => {
            e.preventDefault();
            setRot((r) => ({
              ...r,
              zoom: Math.max(0.4, Math.min(3, r.zoom - e.deltaY * 0.001)),
            }));
          }}
          className="w-full h-60 cursor-grab active:cursor-grabbing block"
        />
      )}
    </div>
  );
};

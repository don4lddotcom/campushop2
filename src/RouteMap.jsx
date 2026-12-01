import { useEffect, useRef, useState } from 'react';

const ROUTE = 'M46 206 L46 124 L150 124 L150 66 L304 66';
const BLOCKS = [
  [14, 20, 84, 64], [112, 14, 70, 78], [196, 24, 90, 52], [310, 30, 40, 70],
  [14, 128, 20, 60], [60, 140, 74, 52], [150, 142, 90, 60], [256, 112, 94, 90],
  [60, 202, 80, 28], [160, 214, 100, 20], [280, 214, 70, 20],
];

export default function RouteMap({ progress }) {
  const pathRef = useRef(null);
  const [len, setLen] = useState(0);
  const [pt, setPt] = useState({ x: 46, y: 206 });

  useEffect(() => {
    if (pathRef.current) setLen(pathRef.current.getTotalLength());
  }, []);

  useEffect(() => {
    const p = pathRef.current;
    if (!p || !len) return;
    const q = p.getPointAtLength(len * progress);
    setPt({ x: q.x, y: q.y });
  }, [progress, len]);

  const arrived = progress >= 1;

  return (
    <svg className="route-map" viewBox="0 0 360 240" role="img" aria-label="Map showing your rider approaching the pickup point">
      <rect width="360" height="240" fill="#e4ede6" />
      {BLOCKS.map(([x, y, w, h], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} rx="8" fill="#d3e0d6" />
      ))}
      <path ref={pathRef} d={ROUTE} fill="none" stroke="#b9d3c3" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={ROUTE}
        fill="none"
        stroke="#0e8c54"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={`${len * progress} ${len || 1}`}
      />
      <circle cx="304" cy="66" r="12" fill="#0e8c54" stroke="#fff" strokeWidth="4" />
      <circle cx="304" cy="66" r="4" fill="#fff" />
      {!arrived && <circle className="pulse" cx={pt.x} cy={pt.y} r="14" fill="#f7b500" opacity="0.35" />}
      <circle cx={pt.x} cy={pt.y} r="11" fill="#f7b500" stroke="#fff" strokeWidth="4" />
    </svg>
  );
}

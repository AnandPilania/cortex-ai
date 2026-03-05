import { useState, useMemo, useCallback } from 'react';
import { cn } from '../lib/utils';

const PALETTE = [
    '#6366f1',
    '#22d3ee',
    '#f59e0b',
    '#34d399',
    '#f87171',
    '#a78bfa',
    '#fb923c',
    '#38bdf8',
    '#4ade80',
    '#e879f9',
];

function parseMarkdownTable(text) {
    const lines = text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    const tableStart = lines.findIndex((l) => l.startsWith('|') && l.endsWith('|'));
    if (tableStart === -1) return null;

    const tableLines = [];
    for (let i = tableStart; i < lines.length; i++) {
        if (!lines[i].startsWith('|')) break;
        tableLines.push(lines[i]);
    }
    if (tableLines.length < 3) return null;

    const parse = (row) =>
        row
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean);
    const headers = parse(tableLines[0]);
    if (headers.length < 2) return null;
    if (!/^[\s|:\-]+$/.test(tableLines[1])) return null;

    const rows = tableLines
        .slice(2)
        .map((line) => {
            const cells = parse(line);
            const row = {};
            headers.forEach((h, i) => {
                const raw = cells[i] ?? '';
                const n = parseFloat(raw.replace(/[$,%]/g, '').replace(/,/g, ''));
                row[h] = Number.isFinite(n) ? n : raw;
            });
            return row;
        })
        .filter((r) => Object.values(r).some((v) => v !== ''));

    return rows.length >= 2 ? { headers, rows } : null;
}

function parseJsonArray(text) {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, text];
    const raw = match[1] || text;
    const arrMatch = raw.match(/\[\s*\{[\s\S]*?\}\s*\]/);
    if (!arrMatch) return null;
    try {
        const arr = JSON.parse(arrMatch[0]);
        if (!Array.isArray(arr) || arr.length < 2) return null;
        if (typeof arr[0] !== 'object' || arr[0] === null) return null;
        const headers = Object.keys(arr[0]);
        if (headers.length < 2) return null;
        const rows = arr.map((item) => {
            const row = {};
            headers.forEach((h) => {
                const v = item[h];
                const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[$,%,]/g, ''));
                row[h] = Number.isFinite(n) ? n : String(v ?? '');
            });
            return row;
        });
        return { headers, rows };
    } catch {
        return null;
    }
}

function extractData(content) {
    const t = parseMarkdownTable(content);
    if (t && getNumericCols(t.headers, t.rows).length >= 1) return t;
    const j = parseJsonArray(content);
    if (j && getNumericCols(j.headers, j.rows).length >= 1) return j;
    return null;
}

function getNumericCols(headers, rows) {
    return headers.filter((h) => rows.some((r) => typeof r[h] === 'number'));
}
function getLabelCol(headers, numericCols) {
    return headers.find((h) => !numericCols.includes(h)) ?? headers[0];
}

const W = 560,
    H = 220,
    PAD = { top: 12, right: 16, bottom: 48, left: 52 };
const IW = W - PAD.left - PAD.right;
const IH = H - PAD.top - PAD.bottom;

function scaleLinear(domain, range) {
    const [d0, d1] = domain,
        [r0, r1] = range;
    return (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
}

function niceMax(values) {
    const max = Math.max(...values, 0);
    if (max === 0) return 1;
    const magnitude = Math.pow(10, Math.floor(Math.log10(max)));
    return Math.ceil(max / magnitude) * magnitude;
}

function formatVal(v) {
    if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1) + 'B';
    if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1) + 'M';
    if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1) + 'k';
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function truncLabel(s, max = 10) {
    s = String(s);
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function useTooltip() {
    const [tip, setTip] = useState(null);
    const show = useCallback((x, y, label, entries) => setTip({ x, y, label, entries }), []);
    const hide = useCallback(() => setTip(null), []);
    return { tip, show, hide };
}

function Tooltip({ tip }) {
    if (!tip) return null;
    const { x, y, label, entries } = tip;
    const boxW = 160,
        boxH = 24 + entries.length * 18;
    const bx = Math.min(x + 12, W - boxW - 4);
    const by = Math.max(y - boxH / 2, 4);
    return (
        <g pointerEvents="none">
            <rect
                x={bx}
                y={by}
                width={boxW}
                height={boxH}
                rx={6}
                fill="hsl(var(--card))"
                stroke="hsl(var(--border))"
                strokeWidth={1}
            />
            <text x={bx + 8} y={by + 14} fontSize={10} fontWeight={600} fill="hsl(var(--foreground))">
                {truncLabel(label, 20)}
            </text>
            {entries.map((e, i) => (
                <g key={i}>
                    <circle cx={bx + 10} cy={by + 24 + i * 18} r={4} fill={e.color} />
                    <text x={bx + 18} y={by + 28 + i * 18} fontSize={10} fill="hsl(var(--muted-foreground))">
                        {truncLabel(e.key, 12)}:{' '}
                        <tspan fontWeight={600} fill="hsl(var(--foreground))">
                            {formatVal(e.val)}
                        </tspan>
                    </text>
                </g>
            ))}
        </g>
    );
}

function Axes({ rows, labelCol, yMax, yTicks = 5 }) {
    const yScale = scaleLinear([0, yMax], [IH, 0]);
    const ticks = Array.from({ length: yTicks + 1 }, (_, i) => (yMax / yTicks) * i);
    const n = rows.length;

    return (
        <g transform={`translate(${PAD.left},${PAD.top})`}>
            {ticks.map((t, i) => (
                <g key={t || i}>
                    <line
                        x1={0}
                        y1={yScale(t)}
                        x2={IW}
                        y2={yScale(t)}
                        stroke="hsl(var(--border))"
                        strokeDasharray="3 3"
                        strokeOpacity={0.6}
                    />
                    <text x={-6} y={yScale(t) + 4} textAnchor="end" fontSize={9} fill="hsl(var(--muted-foreground))">
                        {formatVal(t)}
                    </text>
                </g>
            ))}
            <line x1={0} y1={IH} x2={IW} y2={IH} stroke="hsl(var(--border))" />
            {rows.map((r, i) => {
                const x = (i + 0.5) * (IW / n);
                const label = truncLabel(String(r[labelCol] ?? i), Math.max(6, Math.floor(14 / (n / 8 + 1))));
                return (
                    <text
                        key={i}
                        x={x}
                        y={IH + 14}
                        textAnchor="middle"
                        fontSize={9}
                        fill="hsl(var(--muted-foreground))"
                        transform={n > 8 ? `rotate(-35,${x},${IH + 14})` : undefined}
                    >
                        {label}
                    </text>
                );
            })}
        </g>
    );
}

function BarChart({ rows, labelCol, valueCols }) {
    const { tip, show, hide } = useTooltip();
    const yMax = niceMax(rows.flatMap((r) => valueCols.map((c) => r[c] ?? 0)));
    const yScale = scaleLinear([0, yMax], [IH, 0]);
    const n = rows.length,
        nc = valueCols.length;
    const slotW = IW / n;
    const barW = Math.min((slotW * 0.7) / nc, 36);
    const groupW = barW * nc;

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: H }}>
            <Axes rows={rows} labelCol={labelCol} yMax={yMax} />
            <g transform={`translate(${PAD.left},${PAD.top})`}>
                {rows.map((row, i) =>
                    valueCols.map((col, ci) => {
                        const val = row[col] ?? 0;
                        const barH = IH - yScale(val);
                        const x = i * slotW + (slotW - groupW) / 2 + ci * barW;
                        const y = yScale(val);
                        const color = PALETTE[ci % PALETTE.length];
                        return (
                            <rect
                                key={`${i}-${ci}`}
                                x={x}
                                y={y}
                                width={barW - 2}
                                height={barH}
                                fill={color}
                                fillOpacity={0.85}
                                rx={2}
                                onMouseMove={(e) =>
                                    show(
                                        x + PAD.left,
                                        y + PAD.top,
                                        row[labelCol],
                                        valueCols.map((c, k) => ({
                                            key: c,
                                            val: row[c] ?? 0,
                                            color: PALETTE[k % PALETTE.length],
                                        })),
                                    )
                                }
                                onMouseLeave={hide}
                                style={{ cursor: 'pointer' }}
                            />
                        );
                    }),
                )}
            </g>
            <Tooltip tip={tip} />
        </svg>
    );
}

function LineChart({ rows, labelCol, valueCols, area = false }) {
    const { tip, show, hide } = useTooltip();
    const yMax = niceMax(rows.flatMap((r) => valueCols.map((c) => r[c] ?? 0)));
    const yScale = scaleLinear([0, yMax], [IH, 0]);
    const n = rows.length;
    const xOf = (i) => (i / Math.max(n - 1, 1)) * IW;

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: H }}>
            <Axes rows={rows} labelCol={labelCol} yMax={yMax} />
            <g transform={`translate(${PAD.left},${PAD.top})`}>
                {valueCols.map((col, ci) => {
                    const color = PALETTE[ci % PALETTE.length];
                    const pts = rows.map((r, i) => [xOf(i), yScale(r[col] ?? 0)]);
                    const pathD = pts
                        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
                        .join(' ');
                    const areaD =
                        pathD + ` L${pts[pts.length - 1][0].toFixed(1)},${IH} L${pts[0][0].toFixed(1)},${IH} Z`;

                    return (
                        <g key={col || ci}>
                            {area && <path d={areaD} fill={color} fillOpacity={0.12} stroke="none" />}
                            <path
                                d={pathD}
                                fill="none"
                                stroke={color}
                                strokeWidth={2}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                            />
                            {pts.map(([x, y], i) => (
                                <circle
                                    key={i}
                                    cx={x}
                                    cy={y}
                                    r={n > 20 ? 0 : 3.5}
                                    fill={color}
                                    stroke="hsl(var(--card))"
                                    strokeWidth={1.5}
                                    onMouseMove={() =>
                                        show(
                                            x + PAD.left,
                                            y + PAD.top,
                                            rows[i][labelCol],
                                            valueCols.map((c, k) => ({
                                                key: c,
                                                val: rows[i][c] ?? 0,
                                                color: PALETTE[k % PALETTE.length],
                                            })),
                                        )
                                    }
                                    onMouseLeave={hide}
                                    style={{ cursor: 'pointer' }}
                                />
                            ))}
                        </g>
                    );
                })}
            </g>
            <Tooltip tip={tip} />
        </svg>
    );
}

function PieChart({ rows, labelCol, valueCols }) {
    const [hovered, setHovered] = useState(null);
    const col = valueCols[0];
    const total = rows.reduce((s, r) => s + (r[col] ?? 0), 0);
    const R = 78,
        IR = 42,
        CX = 120,
        CY = 110;

    let angle = -Math.PI / 2;
    const slices = rows.map((r, i) => {
        const val = r[col] ?? 0;
        const frac = val / (total || 1);
        const sweep = frac * 2 * Math.PI;
        const start = angle;
        angle += sweep;
        const color = PALETTE[i % PALETTE.length];
        return { label: String(r[labelCol] ?? i), val, frac, start, sweep, color, i };
    });

    function arcPath(s, e, r, large) {
        const x1 = CX + r * Math.cos(s),
            y1 = CY + r * Math.sin(s);
        const x2 = CX + r * Math.cos(e),
            y2 = CY + r * Math.sin(e);
        return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${large ? 1 : 0} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`;
    }

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: H }}>
            <g>
                {slices.map((sl) => {
                    const large = sl.sweep > Math.PI ? 1 : 0;
                    const end = sl.start + sl.sweep;
                    const outerArc = arcPath(sl.start, end, R, large);
                    const innerArc = arcPath(end, sl.start, IR, large);
                    const d = `${outerArc} L${(CX + IR * Math.cos(end)).toFixed(2)},${(CY + IR * Math.sin(end)).toFixed(2)} ${innerArc} Z`;
                    const isHov = hovered === sl.i;
                    const mid = sl.start + sl.sweep / 2;
                    const tx = CX + (R + 14) * Math.cos(mid);
                    const ty = CY + (R + 14) * Math.sin(mid);

                    return (
                        <g
                            key={sl.i || i}
                            onMouseEnter={() => setHovered(sl.i)}
                            onMouseLeave={() => setHovered(null)}
                            style={{ cursor: 'pointer', transition: 'opacity 0.15s' }}
                            opacity={hovered !== null && !isHov ? 0.55 : 1}
                        >
                            <path
                                d={d}
                                fill={sl.color}
                                transform={
                                    isHov
                                        ? `translate(${(Math.cos(mid) * 5).toFixed(1)},${(Math.sin(mid) * 5).toFixed(1)})`
                                        : ''
                                }
                                style={{ transition: 'transform 0.15s' }}
                            />
                            {sl.frac > 0.06 && (
                                <text
                                    x={tx}
                                    y={ty}
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    fontSize={8.5}
                                    fill="hsl(var(--muted-foreground))"
                                >
                                    {(sl.frac * 100).toFixed(0)}%
                                </text>
                            )}
                        </g>
                    );
                })}
                <text
                    x={CX}
                    y={CY - 6}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={600}
                    fill="hsl(var(--foreground))"
                >
                    {hovered !== null ? truncLabel(slices[hovered].label, 12) : formatVal(total)}
                </text>
                <text x={CX} y={CY + 10} textAnchor="middle" fontSize={9} fill="hsl(var(--muted-foreground))">
                    {hovered !== null ? formatVal(slices[hovered].val) : 'total'}
                </text>
            </g>
            <g transform={`translate(${CX * 2 + 20}, 20)`}>
                {slices.map((sl, i) => (
                    <g
                        key={i}
                        transform={`translate(0, ${i * 18})`}
                        opacity={hovered !== null && hovered !== i ? 0.45 : 1}
                        onMouseEnter={() => setHovered(i)}
                        onMouseLeave={() => setHovered(null)}
                        style={{ cursor: 'pointer' }}
                    >
                        <rect x={0} y={0} width={10} height={10} rx={2} fill={sl.color} />
                        <text x={14} y={9} fontSize={9.5} fill="hsl(var(--foreground))">
                            {truncLabel(sl.label, 18)}
                        </text>
                    </g>
                ))}
            </g>
        </svg>
    );
}

function TableView({ headers, rows }) {
    const [sortCol, setSortCol] = useState(null);
    const [sortDir, setSortDir] = useState(1);

    const sorted = useMemo(() => {
        if (!sortCol) return rows;
        return [...rows].sort((a, b) => {
            const av = a[sortCol],
                bv = b[sortCol];
            if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
            return String(av).localeCompare(String(bv)) * sortDir;
        });
    }, [rows, sortCol, sortDir]);

    const toggleSort = (col) => {
        if (sortCol === col) setSortDir((d) => -d);
        else {
            setSortCol(col);
            setSortDir(-1);
        }
    };

    const numericCols = new Set(getNumericCols(headers, rows));

    return (
        <div className="border-border overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
                <thead>
                    <tr className="border-border bg-secondary/50 border-b">
                        {headers.map((h, i) => (
                            <th
                                key={h || i}
                                className="text-muted-foreground hover:text-foreground cursor-pointer px-3 py-2 text-left font-semibold whitespace-nowrap transition-colors select-none"
                                onClick={() => toggleSort(h)}
                            >
                                {h}
                                {sortCol === h && (
                                    <span className="text-primary ml-1">{sortDir === -1 ? '↓' : '↑'}</span>
                                )}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {sorted.map((row, i) => (
                        <tr
                            key={i}
                            className={cn('border-border/50 border-b', i % 2 === 0 ? 'bg-card/30' : 'bg-secondary/20')}
                        >
                            {headers.map((h, _i) => (
                                <td
                                    key={h || _i}
                                    className={cn(
                                        'text-foreground px-3 py-1.5 whitespace-nowrap',
                                        numericCols.has(h) && 'text-right font-mono tabular-nums',
                                    )}
                                >
                                    {typeof row[h] === 'number' ? row[h].toLocaleString() : String(row[h] ?? '')}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
                <tfoot>
                    <tr className="border-border bg-secondary/40 border-t">
                        {headers.map((h, i) => (
                            <td
                                key={h || i}
                                className={cn(
                                    'text-muted-foreground px-3 py-1.5 text-[10px] font-semibold',
                                    numericCols.has(h) && 'text-right font-mono tabular-nums',
                                )}
                            >
                                {numericCols.has(h)
                                    ? formatVal(rows.reduce((s, r) => s + (r[h] ?? 0), 0))
                                    : `${rows.length} rows`}
                            </td>
                        ))}
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}

function Legend({ valueCols }) {
    if (valueCols.length < 2) return null;
    return (
        <div className="mb-2 flex flex-wrap gap-3">
            {valueCols.map((col, i) => (
                <span key={col || i} className="text-muted-foreground flex items-center gap-1.5 text-[10px]">
                    <span
                        className="inline-block h-2.5 w-2.5 rounded-sm"
                        style={{ backgroundColor: PALETTE[i % PALETTE.length] }}
                    />
                    {col}
                </span>
            ))}
        </div>
    );
}

const CHART_TYPES = [
    { id: 'bar', icon: '▊', label: 'Bar' },
    { id: 'line', icon: '〜', label: 'Line' },
    { id: 'area', icon: '◭', label: 'Area' },
    { id: 'pie', icon: '◔', label: 'Pie' },
    { id: 'table', icon: '☰', label: 'Table' },
];

export default function DataVisualizer({ content }) {
    const parsed = useMemo(() => extractData(content ?? ''), [content]);
    const [chartType, setChartType] = useState('bar');
    const [open, setOpen] = useState(true);

    if (!parsed) return null;

    const { headers, rows } = parsed;
    const numericCols = getNumericCols(headers, rows);
    const labelCol = getLabelCol(headers, numericCols);
    const valueCols = numericCols.filter((c) => c !== labelCol);
    if (valueCols.length === 0) return null;

    return (
        <div className="border-border bg-card/50 mt-3 overflow-hidden rounded-xl border">
            <div className="border-border bg-secondary/30 flex items-center justify-between gap-2 border-b px-3 py-2">
                <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-[11px] font-semibold">📊 Visualize</span>
                    <span className="text-muted-foreground text-[10px]">
                        {rows.length} rows · {headers.length} cols
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <div className="border-border bg-secondary/60 flex gap-px rounded-lg border p-0.5">
                        {CHART_TYPES.map((ct, i) => (
                            <button
                                key={ct.id || i}
                                onClick={() => setChartType(ct.id)}
                                title={ct.label}
                                className={cn(
                                    'rounded-md px-2 py-0.5 text-[11px] font-medium transition-all',
                                    chartType === ct.id
                                        ? 'bg-card text-foreground shadow-sm'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                {ct.icon} {ct.label}
                            </button>
                        ))}
                    </div>
                    <button
                        onClick={() => setOpen((o) => !o)}
                        className="text-muted-foreground hover:text-foreground rounded-md p-1 transition-colors"
                        title={open ? 'Collapse' : 'Expand'}
                    >
                        <svg
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            style={{ transform: open ? 'none' : 'rotate(180deg)', transition: 'transform 0.2s' }}
                        >
                            <polyline points="18 15 12 9 6 15" />
                        </svg>
                    </button>
                </div>
            </div>

            {open && (
                <div className="p-3">
                    {valueCols.length > 1 && chartType !== 'pie' && chartType !== 'table' && (
                        <Legend valueCols={valueCols} />
                    )}
                    {chartType === 'bar' && <BarChart rows={rows} labelCol={labelCol} valueCols={valueCols} />}
                    {chartType === 'line' && <LineChart rows={rows} labelCol={labelCol} valueCols={valueCols} />}
                    {chartType === 'area' && <LineChart rows={rows} labelCol={labelCol} valueCols={valueCols} area />}
                    {chartType === 'pie' && <PieChart rows={rows} labelCol={labelCol} valueCols={valueCols} />}
                    {chartType === 'table' && <TableView headers={headers} rows={rows} />}
                </div>
            )}
        </div>
    );
}

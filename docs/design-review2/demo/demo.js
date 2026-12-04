// =========================================================================
// Inline SVG Icons (Lucide-aligned geometry, zero external CDN dependency)
// =========================================================================
const ICONS = {
	library: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></svg>`,
	history: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>`,
	files: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></svg>`,
	review: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/></svg>`,
	rss: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/></svg>`,
	settings: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
	search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
	sliders: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>`,
	sort: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="M11 4h10"/><path d="M11 8h7"/><path d="M11 12h4"/></svg>`,
	play: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
	pause: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
	back: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>`,
	chevRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`,
	chevDown: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`,
	refresh: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`,
	check: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
	more: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`,
	sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
	moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
	globe: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
	folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>`,
	video: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 11 5 3-5 3v-6Z"/></svg>`,
	scan: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>`,
	download: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
	calendar: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>`,
	alert: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
	trash: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
	user: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>`,
	monitor: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>`,
	info: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
	x: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
	spark: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M3 12h18"/><path d="m5.6 5.6 12.8 12.8"/><path d="m18.4 5.6-12.8 12.8"/></svg>`,
	subtitles: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="14" x="3" y="5" rx="2"/><path d="M7 15h4M15 15h2M7 11h2M13 11h4"/></svg>`,
	external: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
	hardDrive: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/></svg>`,
	lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
	cpu: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/></svg>`,
};

// =========================================================================
// Bespoke Offline Inline SVG Poster & Banner Artwork Generator
// =========================================================================
function posterSVG(art, banner = false) {
	const vb = banner ? "0 0 960 280" : "0 0 240 360";
	const w = banner ? 960 : 240;
	const h = banner ? 280 : 360;
	const shapes = {
		moon: `<circle cx="${w * 0.72}" cy="${h * 0.3}" r="${banner ? 92 : 54}" fill="${art.c3}" opacity="0.88"/><circle cx="${w * 0.72}" cy="${h * 0.3}" r="${banner ? 135 : 82}" fill="${art.c3}" opacity="0.16"/><path d="M0 ${h * 0.76} Q${w * 0.3} ${h * 0.58} ${w * 0.6} ${h * 0.74} T${w} ${h * 0.66} L${w} ${h} L0 ${h} Z" fill="${art.c1}" opacity="0.72"/><path d="M0 ${h * 0.86} Q${w * 0.45} ${h * 0.7} ${w} ${h * 0.82} L${w} ${h} L0 ${h} Z" fill="#0B1021" opacity="0.52"/>`,
		blossom: `<circle cx="${w * 0.26}" cy="${h * 0.28}" r="${banner ? 120 : 76}" fill="${art.c3}" opacity="0.24"/><circle cx="${w * 0.78}" cy="${h * 0.68}" r="${banner ? 140 : 88}" fill="${art.c2}" opacity="0.32"/><path d="M${w * 0.12} ${h * 0.85} C${w * 0.25} ${h * 0.32}, ${w * 0.72} ${h * 0.24}, ${w * 0.88} ${h * 0.12}" stroke="${art.c3}" stroke-width="${banner ? 6 : 4}" fill="none" opacity="0.65"/><circle cx="${w * 0.64}" cy="${h * 0.34}" r="${banner ? 12 : 8}" fill="#FFF7ED" opacity="0.85"/><circle cx="${w * 0.48}" cy="${h * 0.48}" r="${banner ? 8 : 6}" fill="#FDE68A" opacity="0.8"/>`,
		neon: `<rect x="${w * 0.14}" y="${h * 0.16}" width="${w * 0.72}" height="${h * 0.56}" rx="18" fill="none" stroke="${art.c3}" stroke-width="3" opacity="0.65"/><polygon points="${w * 0.32},${h * 0.78} ${w * 0.58},${h * 0.22} ${w * 0.84},${h * 0.78}" fill="${art.c3}" opacity="0.28"/><circle cx="${w * 0.3}" cy="${h * 0.34}" r="${banner ? 56 : 36}" fill="#F472B6" opacity="0.72"/><line x1="0" y1="${h * 0.72}" x2="${w}" y2="${h * 0.44}" stroke="#FDE047" stroke-width="3" opacity="0.75"/>`,
		ember: `<ellipse cx="${w * 0.5}" cy="${h * 0.85}" rx="${w * 0.55}" ry="${h * 0.32}" fill="${art.c3}" opacity="0.45"/><path d="M${w * 0.2} ${h} L${w * 0.45} ${h * 0.28} L${w * 0.62} ${h * 0.52} L${w * 0.78} ${h * 0.2} L${w} ${h} Z" fill="#1C1917" opacity="0.45"/><circle cx="${w * 0.52}" cy="${h * 0.38}" r="${banner ? 52 : 34}" fill="#FEF3C7" opacity="0.85"/>`,
		ocean: `<circle cx="${w * 0.5}" cy="${h * 0.36}" r="${banner ? 88 : 56}" fill="#E0F2FE" opacity="0.75"/><path d="M0 ${h * 0.62} Q${w * 0.25} ${h * 0.52} ${w * 0.5} ${h * 0.62} T${w} ${h * 0.6} L${w} ${h} L0 ${h} Z" fill="${art.c3}" opacity="0.48"/><path d="M0 ${h * 0.76} Q${w * 0.35} ${h * 0.68} ${w * 0.7} ${h * 0.78} T${w} ${h * 0.74} L${w} ${h} L0 ${h} Z" fill="#0C4A6E" opacity="0.58"/>`,
		prism: `<polygon points="${w * 0.5},${h * 0.12} ${w * 0.85},${h * 0.76} ${w * 0.15},${h * 0.76}" fill="${art.c3}" opacity="0.28"/><polygon points="${w * 0.5},${h * 0.22} ${w * 0.74},${h * 0.68} ${w * 0.26},${h * 0.68}" fill="none" stroke="#F8FAFC" stroke-width="2.5" opacity="0.75"/><circle cx="${w * 0.5}" cy="${h * 0.48}" r="${banner ? 36 : 22}" fill="#FFF" opacity="0.9"/>`,
	};
	return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid slice" class="w-full h-full block" aria-hidden="true">
        <defs>
          <linearGradient id="g-${art.id}-${banner ? "b" : "p"}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${art.c1}"/>
            <stop offset="55%" stop-color="${art.c2}"/>
            <stop offset="100%" stop-color="${art.c4}"/>
          </linearGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#g-${art.id}-${banner ? "b" : "p"})"/>
        ${shapes[art.motif] || shapes.moon}
        ${!banner ? `<text x="16" y="34" fill="#FFFFFF" opacity="0.72" font-size="11" font-weight="700" letter-spacing="1.4">${art.tag}</text>` : ""}
      </svg>`;
}

// =========================================================================
// Sample Product Dataset (Faithful to Anishelf's Real Domain Model)
// =========================================================================
const WORKS = [
	{
		id: "frieren",
		title: { zh: "葬送的芙莉莲", en: "Frieren: Beyond Journey's End" },
		origTitle: "葬送のフリーレン",
		format: "TV",
		year: 2024,
		status: "RELEASING",
		provider: "Bangumi",
		totalEps: 28,
		airedEps: 22,
		localEps: 19,
		watchedEps: 17,
		resume: { ep: 18, pos: "14:22", dur: "24:05", pct: 60 },
		viewingStatus: "watching",
		scope: "local",
		sub: {
			state: "active",
			mode: "automatic",
			startEp: 1,
			nextCheck: "18m",
			source: "Mikan · ANi 1080p",
			label: { zh: "等待第 20 话", en: "Waiting Ep 20" },
		},
		art: {
			id: "fr",
			c1: "#1E293B",
			c2: "#3B5998",
			c3: "#93C5FD",
			c4: "#0F172A",
			motif: "moon",
			tag: "MADHOUSE",
		},
		synopsis: {
			zh: "打倒魔王的勇者一行人凯旋归来。身为精灵的魔法使芙莉莲，在与昔日同伴辛美尔告别后，踏上了重新理解人类情感与记忆的旅途。",
			en: "After a ten-year quest to defeat the Demon King, elven mage Frieren begins a quiet journey across the continent to understand the fleeting lives of her former companions.",
		},
		nextAir: { ep: 23, date: "2026-12-05", time: "23:00" },
		related: [
			{
				type: { zh: "续篇", en: "Sequel" },
				title: { zh: "葬送的芙莉莲 第二季", en: "Frieren Season 2" },
				year: 2026,
			},
			{
				type: { zh: "衍生短片", en: "Spin-off" },
				title: { zh: "○○的魔法", en: "Frieren Mini Anime" },
				year: 2024,
			},
		],
	},
	{
		id: "apothecary",
		title: { zh: "药屋少女的呢喃", en: "The Apothecary Diaries" },
		origTitle: "薬屋のひとりごと",
		format: "TV",
		year: 2024,
		status: "FINISHED",
		provider: "AniList",
		totalEps: 24,
		airedEps: 24,
		localEps: 24,
		watchedEps: 11,
		resume: { ep: 12, pos: "08:45", dur: "23:50", pct: 36 },
		viewingStatus: "watching",
		scope: "local",
		sub: {
			state: "completed",
			mode: "automatic",
			startEp: 1,
			nextCheck: "—",
			source: "DMHY · LoliHouse",
			label: { zh: "已完结", en: "Completed" },
		},
		art: {
			id: "ap",
			c1: "#4C1D24",
			c2: "#9F1239",
			c3: "#FDE68A",
			c4: "#271019",
			motif: "blossom",
			tag: "OLM · TOHO",
		},
		synopsis: {
			zh: "在花街担任药师的少女猫猫被卷入后宫风波，凭借对毒物与药理的狂热好奇心，逐一解开宫廷深处的离奇谜案。",
			en: "Maomao, a sharp-witted apothecary from the pleasure district, unravels courtly mysteries inside the imperial rear palace using her obsessive knowledge of herbs and poisons.",
		},
		nextAir: null,
		related: [
			{
				type: { zh: "续篇", en: "Sequel" },
				title: { zh: "药屋少女的呢喃 第二季", en: "The Apothecary Diaries S2" },
				year: 2025,
			},
		],
	},
	{
		id: "bocchi",
		title: { zh: "孤独摇滚！", en: "Bocchi the Rock!" },
		origTitle: "ぼっち・ざ・ろっく！",
		format: "TV",
		year: 2022,
		status: "FINISHED",
		provider: "Bangumi",
		totalEps: 12,
		airedEps: 12,
		localEps: 12,
		watchedEps: 12,
		resume: null,
		viewingStatus: "completed",
		scope: "local",
		sub: null,
		art: {
			id: "bo",
			c1: "#311042",
			c2: "#7E22CE",
			c3: "#F472B6",
			c4: "#1E1B4B",
			motif: "neon",
			tag: "CLOVERWORKS",
		},
		synopsis: {
			zh: "极度社恐的吉他少女后藤一里，阴差阳错加入了下北泽的乐队“纽带乐队”，在喧闹的Livehouse中迈出了演奏与成长的第一步。",
			en: "Painfully shy guitarist Hitori Gotoh joins Kessoku Band in Shimokitazawa, turning her bedroom practice into electrifying live performances.",
		},
		nextAir: null,
		related: [
			{
				type: { zh: "剧场版总集篇", en: "Summary" },
				title: { zh: "孤独摇滚！Re:", en: "Bocchi the Rock! Re:" },
				year: 2024,
			},
		],
	},
	{
		id: "meshi",
		title: { zh: "迷宫饭", en: "Delicious in Dungeon" },
		origTitle: "ダンジョン飯",
		format: "TV",
		year: 2024,
		status: "FINISHED",
		provider: "AniList",
		totalEps: 24,
		airedEps: 24,
		localEps: 16,
		watchedEps: 14,
		resume: null,
		viewingStatus: "watching",
		scope: "local",
		sub: {
			state: "error",
			mode: "manual",
			startEp: 15,
			nextCheck: "Cooldown",
			source: "Jackett · Nyaa",
			label: { zh: "源站连接失败", en: "Source error" },
		},
		art: {
			id: "me",
			c1: "#451A03",
			c2: "#B45309",
			c3: "#FCD34D",
			c4: "#1C1917",
			motif: "ember",
			tag: "TRIGGER",
		},
		synopsis: {
			zh: "为了救回被炎龙吞下的妹妹，莱欧斯一行人在缺乏补给的迷宫里做出了大胆决定：就地取材，把魔物做成美味料理！",
			en: "To rescue his sister deep inside a labyrinth with no supplies left, Laios and his party embark on an unforgettable culinary survival expedition cooking dungeon monsters.",
		},
		nextAir: null,
		related: [],
	},
	{
		id: "violet",
		title: { zh: "紫罗兰永恒花园", en: "Violet Evergarden" },
		origTitle: "ヴァイオレット・エヴァーガーデン",
		format: "TV",
		year: 2018,
		status: "FINISHED",
		provider: "Bangumi",
		totalEps: 13,
		airedEps: 13,
		localEps: 13,
		watchedEps: 13,
		resume: null,
		viewingStatus: "completed",
		scope: "local",
		sub: null,
		art: {
			id: "vi",
			c1: "#0F2942",
			c2: "#0369A1",
			c3: "#7DD3FC",
			c4: "#13213C",
			motif: "ocean",
			tag: "KYOANI",
		},
		synopsis: {
			zh: "战争结束后，曾被称为“武器”的少女薇尔莉特成为自动手记人偶，在替人们代笔书信的旅途中探寻“爱”的含义。",
			en: "After the war, former soldier Violet Evergarden works as an Auto Memory Doll, writing letters that bridge hearts while searching for the meaning of the words left to her.",
		},
		nextAir: null,
		related: [],
	},
	{
		id: "dandadan",
		title: { zh: "胆大党", en: "DAN DA DAN" },
		origTitle: "ダンダダン",
		format: "TV",
		year: 2025,
		status: "RELEASING",
		provider: "AniList",
		totalEps: 12,
		airedEps: 9,
		localEps: 8,
		watchedEps: 6,
		resume: { ep: 7, pos: "19:10", dur: "24:00", pct: 80 },
		viewingStatus: "watching",
		scope: "local",
		sub: {
			state: "active",
			mode: "automatic",
			startEp: 1,
			nextCheck: "6m",
			source: "Mikan · ANi 1080p",
			label: { zh: "监控第 9 话", en: "Tracking Ep 9" },
		},
		art: {
			id: "da",
			c1: "#1E1B4B",
			c2: "#4F46E5",
			c3: "#22D3EE",
			c4: "#090D1F",
			motif: "prism",
			tag: "SCIENCE SARU",
		},
		synopsis: {
			zh: "相信幽灵却否定外星人的绫濑桃，与相信外星人却否定幽灵的高仓健，各自奔赴灵异地点后卷入了超常异变。",
			en: "Momo believes in ghosts but not aliens; Okarun believes in aliens but not ghosts. Their dare to prove each other wrong spirals into chaotic supernatural battles.",
		},
		nextAir: { ep: 10, date: "2026-12-06", time: "00:26" },
		related: [],
	},
	{
		id: "vinland",
		title: { zh: "冰海战记 第二季", en: "Vinland Saga Season 2" },
		origTitle: "ヴィンランド・サガ",
		format: "TV",
		year: 2023,
		status: "FINISHED",
		provider: "AniList",
		totalEps: 24,
		airedEps: 24,
		localEps: 0,
		watchedEps: 0,
		resume: null,
		viewingStatus: "planned",
		scope: "all",
		sub: {
			state: "paused",
			mode: "manual",
			startEp: 1,
			nextCheck: "Paused",
			source: "Jackett · Nyaa",
			label: { zh: "已暂停", en: "Paused" },
		},
		art: {
			id: "vn",
			c1: "#14262E",
			c2: "#2C4A52",
			c3: "#94A3B8",
			c4: "#0B1418",
			motif: "ocean",
			tag: "MAPPA",
		},
		synopsis: {
			zh: "失去复仇目标的托尔芬在丹麦农场以奴隶身份劳作，在与艾纳尔相遇后逐渐寻找真正的战士之道。",
			en: "Stripped of his purpose, Thorfinn works a Danish farm alongside Einar, slowly discovering redemption and what it means to be a true warrior.",
		},
		nextAir: null,
		related: [],
	},
	{
		id: "suzume",
		title: { zh: "铃芽之旅", en: "Suzume" },
		origTitle: "すずめの戸締まり",
		format: "MOVIE",
		year: 2023,
		status: "FINISHED",
		provider: "Bangumi",
		totalEps: 1,
		airedEps: 1,
		localEps: 1,
		watchedEps: 0,
		resume: null,
		viewingStatus: "planned",
		scope: "local",
		sub: null,
		art: {
			id: "sz",
			c1: "#1D244D",
			c2: "#4338CA",
			c3: "#FCA5A5",
			c4: "#111827",
			motif: "moon",
			tag: "COMIX WAVE",
		},
		synopsis: {
			zh: "九州静谧海港小镇的少女铃芽，遇见了寻找“门”的青年草太，踏上了关上日本各地灾厄之门的奇幻旅途。",
			en: "Seventeen-year-old Suzume joins a mysterious traveler to close supernatural doors across Japan before disaster escapes from the other side.",
		},
		nextAir: null,
		related: [],
	},
];

const FILES_TREE = {
	root: {
		name: "Media",
		crumbs: [{ id: "root", label: "Media" }],
		items: [
			{
				id: "dir-frieren",
				kind: "dir",
				name: "Sousou no Frieren (2024)",
				meta: { zh: "19 个文件 · 14.2 GB", en: "19 files · 14.2 GB" },
			},
			{
				id: "dir-apothecary",
				kind: "dir",
				name: "Kusuriya no Hitorigoto",
				meta: { zh: "24 个文件 · 18.6 GB", en: "24 files · 18.6 GB" },
			},
			{
				id: "dir-dandadan",
				kind: "dir",
				name: "DAN DA DAN [ANi]",
				meta: { zh: "8 个文件 · 6.1 GB", en: "8 files · 6.1 GB" },
			},
			{
				id: "file-suzume",
				kind: "file",
				name: "[VCB-Studio] Suzume [Ma10p_1080p][x265_flac].mkv",
				size: "6.42 GB",
				status: "prepared",
				workId: "suzume",
				ep: 1,
			},
		],
	},
	"dir-frieren": {
		name: "Sousou no Frieren (2024)",
		crumbs: [
			{ id: "root", label: "Media" },
			{ id: "dir-frieren", label: "Sousou no Frieren (2024)" },
		],
		items: [
			{
				id: "f-17",
				kind: "file",
				name: "[ANi] Sousou no Frieren - 17 [1080P][Baha][WEB-DL].mp4",
				size: "482 MB",
				status: "direct",
				workId: "frieren",
				ep: 17,
			},
			{
				id: "f-18",
				kind: "file",
				name: "[ANi] Sousou no Frieren - 18 [1080P][HEVC 10bit].mkv",
				size: "814 MB",
				status: "prepared",
				workId: "frieren",
				ep: 18,
			},
			{
				id: "f-19",
				kind: "file",
				name: "[ANi] Sousou no Frieren - 19 [1080P][HEVC 10bit].mkv",
				size: "796 MB",
				status: "needs_prep",
				workId: "frieren",
				ep: 19,
			},
		],
	},
};

const PREPARED_ITEMS = [
	{
		id: "pm-1",
		name: "[ANi] Sousou no Frieren - 18 [1080P].mkv",
		profile: "H.264 1080p · AAC",
		size: "920 MB",
		bytes: 920,
		status: "ready",
		path: "/media/Frieren/18.mkv",
	},
	{
		id: "pm-2",
		name: "[VCB-Studio] Suzume [Ma10p_1080p].mkv",
		profile: "H.264 1080p · AAC",
		size: "3.15 GB",
		bytes: 3225,
		status: "ready",
		path: "/media/Suzume.mkv",
	},
	{
		id: "pm-3",
		name: "[LoliHouse] Dungeon Meshi - 14 [1080p].mkv",
		profile: "H.264 1080p · AAC",
		size: "845 MB",
		bytes: 845,
		status: "unavailable",
		path: "/media/Meshi/14.mkv",
	},
];

const REVIEW_ITEMS = [
	{
		id: "rev-1",
		decision: "pending",
		file: "[ANi] Sousou no Frieren - 19 [1080P][HEVC].mkv",
		path: "Incoming/Weekly/[ANi] Sousou no Frieren - 19 [1080P][HEVC].mkv",
		chips: ["Ep 19", "1080P", "HEVC", "ANi"],
		suggestions: [
			{
				workId: "frieren",
				score: "96%",
				reason: { zh: "标题与季数匹配", en: "Title & season match" },
			},
			{
				workId: "apothecary",
				score: "21%",
				reason: { zh: "同目录候选", en: "Directory fallback" },
			},
		],
	},
	{
		id: "rev-2",
		decision: "pending",
		file: "02.mkv",
		path: "Unsorted/02.mkv",
		chips: ["Ep 02", "No group"],
		suggestions: [],
	},
	{
		id: "rev-3",
		decision: "confirmed",
		file: "[ANi] DAN DA DAN - 08 [1080P].mp4",
		path: "Media/DAN DA DAN/[ANi] DAN DA DAN - 08 [1080P].mp4",
		chips: ["Ep 08", "1080P", "ANi"],
		mapped: { workId: "dandadan", label: "Episode 8" },
		suggestions: [
			{
				workId: "dandadan",
				score: "99%",
				reason: { zh: "自动匹配", en: "Auto matched" },
			},
		],
	},
	{
		id: "rev-4",
		decision: "rejected",
		file: "NCOP01_Clean_Opening.mkv",
		path: "Media/Bocchi/Extras/NCOP01_Clean_Opening.mkv",
		chips: ["NCOP", "Extra"],
		suggestions: [],
	},
];

// =========================================================================
// I18N Dictionary (Chinese + English)
// =========================================================================
const T = {
	zh: {
		browse: "浏览",
		manage: "管理",
		library: "番剧库",
		history: "观看历史",
		files: "文件",
		review: "识别审核",
		subscriptions: "订阅管理",
		settings: "设置",
		login: "登录",
		tabLibrary: "番剧库",
		tabHistory: "历史",
		tabSubs: "订阅",
		tabReview: "审核",
		tabFiles: "文件",
		searchBtn: "搜索",
		emptyLibrary: "没有符合当前筛选的作品",
		searchTitles: "搜索番剧标题或别名...",
		all: "全部",
		local: "仅本地",
		watching: "在看",
		completed: "看过",
		planned: "想看",
		filters: "筛选",
		sort: "排序",
		sortPriority: "优先未看",
		sortRecent: "最近更新",
		sortTitle: "标题 A–Z",
		trackerSynced: "AniList · 已同步",
		worksCount: (n) => `${n} 部作品`,
		epProgress: (a, b) => `本地 ${a}/${b}`,
		resume: "继续播放",
		playEp: (n) => `播放第 ${n} 话`,
		resumeEp: (n, p) => `继续第 ${n} 话 · ${p}`,
		episodes: "剧集",
		scheduleInfo: "放送与简介",
		related: "关联作品",
		watched: "已看",
		nextUp: "下一话",
		notLocal: "未下载",
		download: "下载",
		play: "播放",
		regular: "正片",
		specials: "特典",
		broadcastPlan: "放送计划",
		synopsis: "简介",
		nextAirLabel: (ep, d, t) => `第 ${ep} 话 · ${d} ${t}`,
		upNext: "下一话",
		markWatched: "标记第 18 话已看",
		markedWatched: "已同步至追番进度",
		tracksQuality: "音轨与版本",
		offlineCache: "离线缓存",
		externalPlayer: "外部播放器",
		originals: "原始文件",
		preparedCopies: "转码副本",
		scanLibrary: "扫描媒体库",
		multiSelect: "批量选择",
		done: "完成",
		deleteSelected: (n) => `删除已选 (${n})`,
		needsReview: "待审核",
		associated: "已关联",
		rejected: "已忽略",
		step1: "选择对应番剧",
		step2: "确认剧集映射",
		step3: "预览并保存",
		reidentify: "重新识别",
		rejectRes: "忽略文件",
		evidence: "解析依据",
		showEvidence: "查看解析依据",
		hideEvidence: "收起解析依据",
		confirmAssoc: "确认关联",
		searchMeta: "搜索元数据...",
		autoHealth: "自动追番订阅运行中 · 监控 5 部作品 · 1 项需关注",
		autoConfig: "自动化设置",
		onlyAttention: "仅看需关注",
		automatic: "自动",
		manual: "手动",
		activity: "动态",
		settingsSub: {
			library: "元数据源、标题语言与媒体目录",
			playback: "转码配置与外部播放器",
			downloads: "自动追番、RSS 源与 qBittorrent",
			account: "AniList / Bangumi 账号与安全",
			desktop: "本地服务、开机启动与托盘行为",
			appearance: "深浅主题与界面语言",
			about: "版本 2.3.3 · 检查更新",
		},
		settingsTitles: {
			library: "媒体库",
			playback: "播放与转码",
			downloads: "订阅与下载",
			account: "账号与安全",
			desktop: "桌面端",
			appearance: "外观与语言",
			about: "关于 Anishelf",
		},
		save: "保存更改",
		cancel: "取消",
		close: "关闭",
		apply: "应用筛选",
		reset: "重置",
		today: "今天",
		yesterday: "昨天",
		earlier: "本周早些时候",
		prepActivity: "1 项转码任务进行中 · 68%",
		signInTitle: "登录 Anishelf",
		signInSub: "连接到您的个人动画媒体库",
		serverModeLocal: "本地媒体库",
		serverModeRemote: "远程服务器",
		password: "访问密码",
		signInBtn: "登录",
		toastSample: "已刷新 AniList 追番进度（同步 8 部作品）",
		notes: {
			library:
				"视觉层级：首屏无巨型续播横幅，直接呈现海报墙；进行中作品右下角直接露出轻量播放键（一键开播），其余本地作品悬停即播；筛选与排序收进次级工具栏/Bottom Sheet。",
			detail:
				"视觉层级：全页仅 Hero 区的“继续播放”使用主强调色填充（Tier 1 唯一焦点）；下方剧集列表中的下一话降为柔和强调（Tier 2），杜绝同屏出现两个高饱和蓝色主按钮争夺视线。",
			player:
				"视觉层级：深色影院画面为绝对主角，下方去除厚重卡片框与强调色块——桌面端为贴合画布的轻量信息 + 幽灵控制栏 + 柔和下一话；移动端为无边框 4 项操作条 + 轻量续播行。",
			history:
				"视觉层级：按时间分组并突出未看完剧集的“继续播放”柔和强调按钮（第一眼直达续播）；已看完条目降级为低调“重看”，顶部刷新退居次要幽灵按钮。",
			files:
				"视觉层级：修正反客为主问题——“扫描媒体库”是后台维护操作，降级为中性次要按钮，不再独占全页蓝色；真正的核心操作（视频文件直接“播放”、离线就绪直播、多选清理）在列表行内一眼可见。",
			review:
				"视觉层级：待审核条目右侧的“处理”升格为柔和强调按钮，视线立刻落在待办文件上，而顶部“全部重新识别”保持中性次要工具层级；审核详情页仅最终“确认关联”使用主填充按钮。",
			subscriptions:
				"视觉层级：移除桌面顶部重复的“自动化配置”按钮；正常订阅保持平静文字与幽灵操作，唯有异常订阅行直接透出“重试”恢复按钮，一眼定位需要人工介入的条目。",
			settings:
				"视觉层级：开关与下拉即时生效无需保存按钮；资源目录的“保存并扫描”在未编辑时保持静默中性态，仅当路径发生改动后才升格为主强调按钮，避免静止页面出现无意义的大块蓝色。",
			login:
				"视觉层级：登录页唯一核心动作“登录”使用高对比主按钮，离线缓存与外观切换退居底部分隔线之下。",
		},
	},
	en: {
		browse: "BROWSE",
		manage: "MANAGE",
		library: "Library",
		history: "History",
		files: "Files",
		review: "Review",
		subscriptions: "Subscriptions",
		settings: "Settings",
		login: "Sign in",
		tabLibrary: "Library",
		tabHistory: "History",
		tabSubs: "Subs",
		tabReview: "Review",
		tabFiles: "Files",
		searchBtn: "Search",
		emptyLibrary: "No anime match the active filters",
		searchTitles: "Search anime titles or aliases...",
		all: "All",
		local: "Local",
		watching: "Watching",
		completed: "Completed",
		planned: "Planned",
		filters: "Filters",
		sort: "Sort",
		sortPriority: "Playback priority",
		sortRecent: "Recently updated",
		sortTitle: "Title A–Z",
		trackerSynced: "AniList · Synced",
		worksCount: (n) => `${n} works`,
		epProgress: (a, b) => `${a}/${b} local`,
		resume: "Resume",
		playEp: (n) => `Play Episode ${n}`,
		resumeEp: (n, p) => `Resume Ep ${n} · ${p}`,
		episodes: "Episodes",
		scheduleInfo: "Schedule & Info",
		related: "Related",
		watched: "Watched",
		nextUp: "Next up",
		notLocal: "Unavailable",
		download: "Download",
		play: "Play",
		regular: "Regular",
		specials: "Specials",
		broadcastPlan: "Broadcast schedule",
		synopsis: "Synopsis",
		nextAirLabel: (ep, d, t) => `Ep ${ep} · ${d} ${t}`,
		upNext: "Up next",
		markWatched: "Mark Ep 18 watched",
		markedWatched: "Synced to tracker",
		tracksQuality: "Tracks & Quality",
		offlineCache: "Offline cache",
		externalPlayer: "External player",
		originals: "Original files",
		preparedCopies: "Prepared copies",
		scanLibrary: "Scan library",
		multiSelect: "Select",
		done: "Done",
		deleteSelected: (n) => `Delete selected (${n})`,
		needsReview: "Needs review",
		associated: "Associated",
		rejected: "Rejected",
		step1: "Choose the anime",
		step2: "Map episode",
		step3: "Preview & confirm",
		reidentify: "Re-identify",
		rejectRes: "Reject",
		evidence: "Parsed evidence",
		showEvidence: "Show evidence",
		hideEvidence: "Hide evidence",
		confirmAssoc: "Confirm association",
		searchMeta: "Search metadata...",
		autoHealth:
			"Watching automation active · 5 works monitored · 1 needs attention",
		autoConfig: "Configure",
		onlyAttention: "Needs attention",
		automatic: "Auto",
		manual: "Manual",
		activity: "Activity",
		settingsSub: {
			library: "Metadata source, title language & folders",
			playback: "Transcode profiles & external players",
			downloads: "Watching automation, RSS & qBittorrent",
			account: "AniList / Bangumi sync & security",
			desktop: "Local server, startup & tray behavior",
			appearance: "Theme mode & interface language",
			about: "Version 2.3.3 · Check for updates",
		},
		settingsTitles: {
			library: "Library",
			playback: "Playback",
			downloads: "Downloads",
			account: "Account",
			desktop: "Desktop",
			appearance: "Appearance",
			about: "About",
		},
		save: "Save changes",
		cancel: "Cancel",
		close: "Close",
		apply: "Apply filters",
		reset: "Reset",
		today: "Today",
		yesterday: "Yesterday",
		earlier: "Earlier this week",
		prepActivity: "1 preparation task running · 68%",
		signInTitle: "Sign in to Anishelf",
		signInSub: "Connect to your personal anime media library",
		serverModeLocal: "Local Library",
		serverModeRemote: "Remote Server",
		password: "Password",
		signInBtn: "Sign in",
		toastSample: "Refreshed AniList tracking state (8 works synced)",
		notes: {
			library:
				"Hierarchy: Poster wall leads immediately without a giant Continue Watching banner. In-progress posters expose a crisp 1-tap play pill upfront; other local works reveal quick-play on hover; filters/sort sit quietly in secondary controls.",
			detail:
				"Hierarchy: Only the Hero Play/Resume CTA uses the solid Tier-1 accent fill. The Next Up row beneath uses a soft-accent Tier-2 button so two solid primary blocks never compete in the same viewport.",
			player:
				"Hierarchy: The dark cinema stage owns focus. Post-video actions stay flush and borderless on canvas—zero solid accent blocks competing with playback.",
			history:
				"Hierarchy: Unfinished episodes elevate Resume to a soft-accent Tier-2 action for immediate scanning; completed episodes demote to a quiet neutral Rewatch; Refresh stays a subtle ghost utility.",
			files:
				"Hierarchy: Demotes Scan Library from a loud filled primary block to a quiet neutral utility—scanning is background maintenance, not the core task. Video rows expose direct Play buttons upfront; cleanup moves out of inline red trash icons into Select mode.",
			review:
				"Hierarchy: Pending rows elevate Inspect to a clear soft-accent button so actionable items stand out immediately above Re-identify All. Inside the inspector, only final Confirm Association gets the solid Tier-1 fill.",
			subscriptions:
				"Hierarchy: Removes the duplicate Automation Settings button. Healthy feeds recede with quiet ghost controls, while the single failed subscription surfaces a direct inline Retry button right on the row.",
			settings:
				"Hierarchy: Switches and selects save immediately without save buttons. Resource Directories keeps Save neutral until edited, promoting to solid primary only when changes are dirty.",
			login:
				"Hierarchy: Single focused Sign-in primary CTA; Offline Cache and theme toggle sit quietly below the divider.",
		},
	},
};

// =========================================================================
// Application State
// =========================================================================
const state = {
	viewport: "desktop", // desktop | tablet | mobile
	theme: "dark", // light | dark
	accent: "blue", // blue (Apple Blue) | rose (Apple Music) | mono (Apple TV / X)
	lang: "zh", // zh | en
	showNotes: false,
	page: "library", // library | detail | player | history | files | prepared | offline | review | review-inspect | subscriptions | settings | login
	// Page-specific interactive state
	search: "",
	scope: "local",
	statusChip: "all",
	sort: "priority",
	activeWorkId: "frieren",
	detailTab: "episodes",
	detailEpKind: "regular",
	playerEp: 18,
	playerPlaying: false,
	playerProgress: 60,
	playerMarkedWatched: false,
	dirId: "root",
	preparedSelectMode: false,
	preparedSelected: ["pm-1"],
	reviewTab: "pending",
	reviewItemId: "rev-1",
	reviewChosenWork: "frieren",
	reviewEvidenceOpen: false,
	subType: "all",
	subAttentionOnly: false,
	settingsSection: "library",
	mobileSettingsDrilled: false,
	dirsDirty: false,
	dirPath1: "/mnt/nas/anime/2025",
	dirPathNew: "",
	settingsSwitches: {
		autoWatch: true,
		autoPrep: true,
		tray: true,
		wakeLock: true,
	},
	loginMode: "remote",
	// Overlays
	sheet: null, // null | 'filters' | 'sort' | 'player-options' | 'sub-activity' | 'prep-queue'
	sheetPayload: null,
	toast: null,
	toastTimer: null,
};

function t(key) {
	return T[state.lang][key];
}
function wTitle(work) {
	return work.title[state.lang];
}
function getWork(id) {
	return WORKS.find((w) => w.id === id) || WORKS[0];
}

window.markDirsDirty = function markDirsDirty(field, value) {
	if (field) state[field] = value;
	if (!state.dirsDirty) {
		state.dirsDirty = true;
		console.debug("[design-review2] Resource directories marked dirty");
		const saveBtn = document.getElementById("ani-dirs-save");
		const statusEl = document.getElementById("ani-dirs-status");
		if (saveBtn) {
			saveBtn.disabled = false;
			saveBtn.className = "ani-btn-primary h-9 px-4 text-xs cursor-pointer";
			saveBtn.textContent = state.lang === "zh" ? "保存并扫描" : "Save & scan";
		}
		if (statusEl) {
			statusEl.textContent =
				state.lang === "zh"
					? "有未保存的目录变更"
					: "Unsaved directory changes";
		}
	}
};

function showToast(msg, tone = "success") {
	clearTimeout(state.toastTimer);
	state.toast = { msg, tone };
	render();
	state.toastTimer = setTimeout(() => {
		state.toast = null;
		render();
	}, 3400);
}

function navigate(page, extra = {}) {
	console.debug("[design-review2] Navigate", {
		page,
		viewport: state.viewport,
	});
	Object.assign(state, { page, sheet: null, ...extra });
	if (page === "settings" && state.viewport === "mobile") {
		state.mobileSettingsDrilled = false;
	}
	document.getElementById("quick-page-select").value = page;
	render();
	const scroller = document.querySelector(".ani-scroll");
	if (scroller) scroller.scrollTop = 0;
}

// =========================================================================
// Shared UI Helpers
// =========================================================================
function badge(text, tone = "neutral") {
	const styles = {
		neutral: "background:var(--ani-container-high);color:var(--ani-text-2);",
		accent: "background:var(--ani-accent-soft);color:var(--ani-accent);",
		success: "background:var(--ani-success-soft);color:var(--ani-success);",
		warning: "background:var(--ani-warning-soft);color:var(--ani-warning);",
		danger: "background:var(--ani-danger-soft);color:var(--ani-danger);",
	};
	return `<span class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap" style="${styles[tone]}">${text}</span>`;
}

function noteBanner(noteKey) {
	if (!state.showNotes) return "";
	const txt = T[state.lang].notes[noteKey];
	if (!txt) return "";
	return `<div class="ani-annotation px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2 mb-4">
        <span style="color:var(--ani-accent)" class="mt-0.5 shrink-0">${ICONS.spark}</span>
        <span>${txt}</span>
      </div>`;
}

// =========================================================================
// Page Renderers
// =========================================================================

// 1. LIBRARY PAGE
function renderLibrary() {
	const isMobile = state.viewport === "mobile";
	const filtered = WORKS.filter((w) => {
		if (state.scope === "local" && w.localEps === 0) return false;
		if (state.statusChip !== "all" && w.viewingStatus !== state.statusChip)
			return false;
		if (state.search.trim()) {
			const q = state.search.toLowerCase();
			return (
				w.title.zh.toLowerCase().includes(q) ||
				w.title.en.toLowerCase().includes(q) ||
				w.origTitle.toLowerCase().includes(q)
			);
		}
		return true;
	});
	if (state.sort === "title")
		filtered.sort((a, b) => wTitle(a).localeCompare(wTitle(b)));
	else if (state.sort === "recent") filtered.sort((a, b) => b.year - a.year);

	const gridCols = isMobile
		? "grid-cols-2 gap-x-3.5 gap-y-5"
		: state.viewport === "tablet"
			? "grid-cols-3 gap-x-4 gap-y-6"
			: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-5 gap-y-7";

	const chips = [
		{ k: "all", l: t("all") },
		{ k: "watching", l: t("watching") },
		{ k: "completed", l: t("completed") },
		{ k: "planned", l: t("planned") },
	];

	const activeFilterCount =
		(state.scope !== "local" ? 1 : 0) + (state.statusChip !== "all" ? 1 : 0);

	return `
        ${noteBanner("library")}
        ${
					!isMobile
						? `
          <div class="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <div class="flex items-baseline gap-2.5">
                <h1 class="text-2xl font-bold tracking-tight">${t("library")}</h1>
                <span class="text-xs font-medium tabular-nums" style="color:var(--ani-text-3)">${t("worksCount")(filtered.length)}</span>
              </div>
            </div>
            <button onclick="showToast('${t("toastSample")}')" class="ani-btn-neutral inline-flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer">
              <span class="size-2 rounded-full" style="background:var(--ani-success)"></span>
              <span>${t("trackerSynced")}</span>
              <span style="color:var(--ani-text-3)">${ICONS.refresh}</span>
            </button>
          </div>
        `
						: ""
				}

        <!-- Unified Compact Control Dock -->
        <div class="${isMobile ? "space-y-2.5 mb-4" : "flex flex-wrap items-center gap-2.5 mb-6"}">
          <div class="relative ${isMobile ? "w-full flex items-center gap-2" : "flex-1 min-w-[220px] max-w-md"}">
            <div class="relative flex-1">
              <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style="color:var(--ani-text-3)">${ICONS.search}</span>
              <input id="ani-lib-search" type="search" value="${state.search.replace(/"/g, "&quot;")}" oninput="state.search=this.value;render({preserveSearchFocus:true});" placeholder="${t("searchTitles")}"
                class="ani-input w-full h-10 pl-9 pr-3 text-sm rounded-full" />
            </div>
            ${
							isMobile
								? `
              <button onclick="state.sheet='filters';render();" class="ani-btn-neutral relative flex size-10 shrink-0 items-center justify-center rounded-full cursor-pointer" aria-label="${t("filters")}">
                ${ICONS.sliders}
                ${activeFilterCount ? `<span class="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full text-[11px] font-bold" style="background:var(--ani-accent);color:var(--ani-accent-fg)">${activeFilterCount}</span>` : ""}
              </button>
              <button onclick="state.sheet='sort';render();" class="ani-btn-neutral flex size-10 shrink-0 items-center justify-center rounded-full cursor-pointer" aria-label="${t("sort")}">
                ${ICONS.sort}
              </button>
            `
								: ""
						}
          </div>

          ${
						!isMobile
							? `
            <div class="ani-segment">
              <button onclick="state.scope='local';render();" class="ani-segment-btn ${state.scope === "local" ? "active" : ""}">${t("local")}</button>
              <button onclick="state.scope='all';render();" class="ani-segment-btn ${state.scope === "all" ? "active" : ""}">${t("all")}</button>
            </div>
          `
							: ""
					}

          <!-- Horizontally scrollable quick status chips (YouTube / X Monochrome Active Pill) -->
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar ${isMobile ? "-mx-4 px-4" : ""}">
            ${chips
							.map(
								(c) => `
              <button onclick="state.statusChip='${c.k}';render();"
                class="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                style="${state.statusChip === c.k ? "background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg);" : "background:var(--ani-container);color:var(--ani-text-2);border:1px solid var(--ani-border);"}">
                ${c.l}
              </button>
            `,
							)
							.join("")}
            ${
							isMobile
								? `
              <button onclick="state.scope=state.scope==='local'?'all':'local';render();"
                class="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer"
                style="${state.scope === "all" ? "background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg);" : "background:var(--ani-container);color:var(--ani-text-2);border:1px solid var(--ani-border);"}">
                ${state.scope === "local" ? t("local") : t("all")}
              </button>
            `
								: ""
						}
          </div>

          ${
						!isMobile
							? `
            <div class="flex items-center gap-2 ml-auto">
              <button onclick="state.sheet='filters';render();" class="ani-btn-neutral inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">
                ${ICONS.sliders} <span>${t("filters")}</span>
                ${activeFilterCount ? `<span class="rounded-full px-1.5 text-[11px] font-bold" style="background:var(--ani-container-high);color:var(--ani-text)">${activeFilterCount}</span>` : ""}
              </button>
              <button onclick="state.sheet='sort';render();" class="ani-btn-neutral inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">
                ${ICONS.sort} <span>${state.sort === "priority" ? t("sortPriority") : state.sort === "recent" ? t("sortRecent") : t("sortTitle")}</span>
              </button>
            </div>
          `
							: ""
					}
        </div>

        <!-- Artwork-Led Poster Grid -->
        ${
					filtered.length === 0
						? `
          <div class="ani-card p-10 text-center space-y-3">
            <div class="mx-auto flex size-12 items-center justify-center rounded-2xl" style="background:var(--ani-container-high);color:var(--ani-text-2)">${ICONS.search}</div>
            <div class="text-sm font-semibold">${t("emptyLibrary")}</div>
            <button onclick="state.search='';state.statusChip='all';state.scope='all';render();" class="ani-btn-tonal h-9 px-4 text-xs cursor-pointer">${t("reset")}</button>
          </div>
        `
						: `<div class="grid ${gridCols}">`
				}
          ${filtered
						.map((w) => {
							const pct = w.totalEps
								? Math.round((w.watchedEps / w.totalEps) * 100)
								: 0;
							const unwatchedLocal = Math.max(0, w.localEps - w.watchedEps);
							const statusIndicator =
								w.viewingStatus === "watching"
									? `<span class="size-2 rounded-full shrink-0" style="background:var(--ani-accent)" title="${t("watching")}"></span>`
									: w.viewingStatus === "completed"
										? `<span class="text-[11px] font-semibold leading-none shrink-0" style="color:var(--ani-text-3)" title="${t("completed")}">✓</span>`
										: `<span class="size-2 rounded-full shrink-0" style="background:var(--ani-border-strong)" title="${t(w.viewingStatus)}"></span>`;
							return `
              <article class="ani-poster-card group min-w-0 flex flex-col">
                <div onclick="navigate('detail', { activeWorkId: '${w.id}', detailTab: 'episodes' })" class="ani-poster cursor-pointer">
                  ${posterSVG(w.art, false)}
                  <!-- Subtle bottom scrim for legibility -->
                  <div class="absolute inset-x-0 bottom-0 h-20 pointer-events-none" style="background:linear-gradient(transparent, rgba(10,10,12,0.82))"></div>

                  <!-- Unwatched local pill (top-left) -->
                  ${
										unwatchedLocal > 0 && w.format !== "MOVIE"
											? `
                    <span class="absolute top-2 left-2 rounded-full px-2 py-0.5 text-xs font-semibold text-white backdrop-blur-md" style="background:rgba(18,18,22,0.72)">
                      +${unwatchedLocal}
                    </span>
                  `
											: ""
									}

                  <!-- Bottom-left concise episode progress + Direct-Play Trigger -->
                  <div class="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-2">
                    <span class="text-xs font-semibold text-white/95 tabular-nums drop-shadow">
                      ${w.format === "MOVIE" ? "MOVIE" : `${w.watchedEps}/${w.totalEps}`}
                    </span>
                    ${
											!isMobile && w.resume
												? `
                      <button onclick="event.stopPropagation(); navigate('player', { activeWorkId: '${w.id}', playerEp: ${w.resume.ep}, playerProgress: ${w.resume.pct} })"
                        class="quick-play inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-lg backdrop-blur-md cursor-pointer"
                        style="background:rgba(255,255,255,0.92);color:#111113">
                        ${ICONS.play} <span>Ep ${w.resume.ep}</span>
                      </button>
                    `
												: !isMobile && w.localEps > 0
													? `
                      <button onclick="event.stopPropagation(); navigate('player', { activeWorkId: '${w.id}', playerEp: ${Math.min(w.localEps, w.watchedEps + 1)}, playerProgress: 0 })"
                        class="hover-play inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-lg backdrop-blur-md cursor-pointer"
                        style="background:rgba(255,255,255,0.92);color:#111113">
                        ${ICONS.play} <span>${t("play")}</span>
                      </button>
                    `
													: isMobile && w.localEps > 0
														? `
                      <button onclick="event.stopPropagation(); navigate('player', { activeWorkId: '${w.id}', playerEp: ${w.resume ? w.resume.ep : Math.min(w.localEps, w.watchedEps + 1)}, playerProgress: ${w.resume ? w.resume.pct : 0} })"
                        class="inline-flex items-center justify-center size-7 rounded-full shadow-md backdrop-blur-md cursor-pointer"
                        style="${w.resume ? "background:rgba(255,255,255,0.94);color:#111113;" : "background:rgba(18,18,22,0.72);color:#ffffff;"}" aria-label="${w.resume ? t("resume") : t("play")}">
                        ${ICONS.play}
                      </button>
                    `
														: ""
										}
                  </div>

                  <!-- Built-in 2.5px bottom-edge progress bar (Only for active partial progress; no green 100% bar) -->
                  ${
										pct > 0 && pct < 100
											? `
                    <div class="absolute inset-x-0 bottom-0 h-[2.5px] bg-white/25">
                      <div class="h-full" style="width:${pct}%;background:var(--ani-accent)"></div>
                    </div>
                  `
											: ""
									}
                </div>

                <!-- Tight 2-Tier Caption -->
                <div onclick="navigate('detail', { activeWorkId: '${w.id}', detailTab: 'episodes' })" class="pt-2.5 px-0.5 cursor-pointer space-y-1">
                  <h2 class="text-sm font-semibold leading-snug line-clamp-2 group-hover:underline decoration-1 underline-offset-2">${wTitle(w)}</h2>
                  <div class="flex items-center justify-between gap-2 text-xs" style="color:var(--ani-text-2)">
                    <span class="truncate tabular-nums">${w.format} · ${w.year} · ${w.localEps}/${w.totalEps}</span>
                    ${statusIndicator}
                  </div>
                </div>
              </article>
            `;
						})
						.join("")}
        ${filtered.length === 0 ? "" : "</div>"}
      `;
}

// 2. WORK DETAIL PAGE
function renderDetail() {
	const w = getWork(state.activeWorkId);
	const isMobile = state.viewport === "mobile";
	const nextEp = w.resume
		? w.resume.ep
		: Math.min(w.totalEps, w.watchedEps + 1);
	const playText = w.resume
		? t("resumeEp")(w.resume.ep, w.resume.pos)
		: t("playEp")(nextEp);

	// Build episode list
	const epCount = Math.min(w.totalEps, 20);
	const episodes = Array.from({ length: epCount }, (_, i) => {
		const num = i + 1;
		const isWatched = num <= w.watchedEps;
		const isNext = num === nextEp;
		const isLocal = num <= w.localEps;
		const isAired = num <= w.airedEps;
		return {
			num,
			isWatched,
			isNext,
			isLocal,
			isAired,
			versions: num === 18 ? 2 : 1,
		};
	});

	const episodeSection = `
        <section class="ani-card overflow-hidden">
          <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 border-b" style="border-color:var(--ani-border)">
            <div class="flex items-center gap-2.5">
              <h2 class="text-base font-semibold">${t("episodes")}</h2>
              <span class="text-xs tabular-nums" style="color:var(--ani-text-3)">${w.localEps} / ${w.totalEps}</span>
            </div>
            <div class="ani-segment">
              <button onclick="state.detailEpKind='regular';render();" class="ani-segment-btn ${state.detailEpKind === "regular" ? "active" : ""}">${t("regular")} (${w.totalEps})</button>
              <button onclick="state.detailEpKind='specials';render();" class="ani-segment-btn ${state.detailEpKind === "specials" ? "active" : ""}">${t("specials")} (2)</button>
            </div>
          </div>
          <ul class="divide-y" style="border-color:var(--ani-border)">
            ${(state.detailEpKind === "regular"
							? episodes.slice(
									Math.max(0, nextEp - 4),
									Math.min(epCount, nextEp + 5),
								)
							: [
									{
										num: "SP1",
										isWatched: true,
										isNext: false,
										isLocal: true,
										isAired: true,
										versions: 1,
									},
									{
										num: "SP2",
										isWatched: false,
										isNext: false,
										isLocal: true,
										isAired: true,
										versions: 1,
									},
								]
						)
							.map(
								(ep) => `
              <li class="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 transition-colors"
                style="border-color:var(--ani-border);${ep.isNext ? "background:var(--ani-nav-active);box-shadow:inset 2.5px 0 0 var(--ani-accent);" : ""}">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums"
                    style="${ep.isNext ? "background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg);" : ep.isWatched ? "background:var(--ani-container-high);color:var(--ani-text-3);" : "background:var(--ani-container-high);color:var(--ani-text-2);"}">
                    ${ep.isWatched ? ICONS.check : ep.num}
                  </div>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-sm font-semibold truncate" style="${ep.isWatched ? "opacity:0.62;" : ""}">
                        ${typeof ep.num === "number" ? (state.lang === "zh" ? `第 ${ep.num} 话` : `Episode ${ep.num}`) : ep.num}
                      </span>
                      ${ep.isNext ? `<span class="text-xs font-semibold" style="color:var(--ani-accent)">${t("nextUp")}</span>` : ""}
                      ${ep.versions > 1 ? badge(state.lang === "zh" ? "2 个版本" : "2 versions", "neutral") : ""}
                    </div>
                    <div class="text-xs truncate" style="color:var(--ani-text-3)">
                      ${ep.isLocal ? (ep.isNext && w.resume ? `${w.resume.pos} / ${w.resume.dur} · HEVC 10-bit` : "1080p · ANi · Ready") : ep.isAired ? t("notLocal") : (state.lang === "zh" ? "尚未放送" : "Upcoming")}
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  ${
										ep.isLocal
											? `
                    <button onclick="navigate('player', { activeWorkId: '${w.id}', playerEp: ${typeof ep.num === "number" ? ep.num : 1}, playerProgress: ${ep.isNext && w.resume ? w.resume.pct : 0} })"
                      class="${ep.isNext ? "ani-btn-accent-soft" : "ani-btn-tonal"} inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">
                      ${ICONS.play} <span>${t("play")}</span>
                    </button>
                    <button onclick="state.sheet='player-options';render();" class="ani-btn-ghost flex size-9 items-center justify-center cursor-pointer" aria-label="More">${ICONS.more}</button>
                  `
											: ep.isAired
												? `
                    <button onclick="showToast('${state.lang === "zh" ? "已提交下载任务" : "Download requested"}')" class="ani-btn-neutral inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">
                      ${ICONS.download} <span>${t("download")}</span>
                    </button>
                  `
												: `
                    <span class="text-xs px-2" style="color:var(--ani-text-3)">12/05</span>
                  `
									}
                </div>
              </li>
            `,
							)
							.join("")}
          </ul>
        </section>
      `;

	const infoRail = `
        <div class="space-y-4">
          ${
						w.nextAir
							? `
            <section class="ani-card p-4 sm:p-5 space-y-2.5">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2 text-sm font-semibold">
                  <span style="color:var(--ani-text-2)">${ICONS.calendar}</span>
                  <span>${t("broadcastPlan")}</span>
                </div>
                ${badge(state.lang === "zh" ? "即将放送" : "Next", "neutral")}
              </div>
              <div class="ani-card-low p-3 flex items-center justify-between">
                <span class="text-sm font-semibold tabular-nums">${t("nextAirLabel")(w.nextAir.ep, w.nextAir.date, w.nextAir.time)}</span>
                <span class="text-xs" style="color:var(--ani-text-3)">GMT+8</span>
              </div>
            </section>
          `
							: ""
					}
          <section class="ani-card p-4 sm:p-5 space-y-2">
            <h2 class="text-sm font-semibold">${t("synopsis")}</h2>
            <p class="text-sm leading-relaxed" style="color:var(--ani-text-2)">${w.synopsis[state.lang]}</p>
          </section>
          ${
						w.related.length
							? `
            <section class="ani-card p-4 sm:p-5 space-y-2.5">
              <h2 class="text-sm font-semibold">${t("related")}</h2>
              <div class="space-y-2">
                ${w.related
									.map(
										(r) => `
                  <div class="ani-card-low px-3 py-2.5 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="text-xs" style="color:var(--ani-text-3)">${r.type[state.lang]} · ${r.year}</div>
                      <div class="text-sm font-medium truncate">${r.title[state.lang]}</div>
                    </div>
                    <span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
                  </div>
                `,
									)
									.join("")}
              </div>
            </section>
          `
							: ""
					}
        </div>
      `;

	return `
        ${noteBanner("detail")}
        <!-- Atmospheric Layered Hero -->
        <section class="ani-card overflow-hidden mb-5">
          <!-- Banner with Integrated Overlay Nav Pills -->
          <div class="relative ${isMobile ? "h-32" : "h-48"} overflow-hidden">
            ${posterSVG(w.art, true)}
            <div class="absolute inset-0" style="background:linear-gradient(180deg, rgba(11,13,18,0.42) 0%, rgba(11,13,18,0.12) 45%, var(--ani-container) 100%)"></div>
            <div class="absolute top-3 left-3 right-3 flex items-center justify-between">
              <button onclick="navigate('library')" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md cursor-pointer" style="background:rgba(15,23,42,0.52)">
                ${ICONS.back} <span>${t("library")}</span>
              </button>
              <button onclick="showToast('${state.lang === "zh" ? "已更新作品元数据" : "Metadata refreshed"}')" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md cursor-pointer" style="background:rgba(15,23,42,0.52)" title="Last updated 2m ago">
                ${ICONS.refresh} ${!isMobile ? `<span>${state.lang === "zh" ? "刷新元数据" : "Refresh"}</span>` : ""}
              </button>
            </div>
          </div>

          <!-- Overlapping Poster + Identity + Action Dock -->
          <div class="${isMobile ? "px-4 pb-4 -mt-12" : "px-6 pb-6 -mt-20"} relative z-10">
            <div class="flex ${isMobile ? "gap-3.5 items-end" : "gap-6 items-end"}">
              <div class="${isMobile ? "w-24" : state.viewport === "tablet" ? "w-32" : "w-40"} shrink-0 ani-poster" style="box-shadow:var(--ani-shadow-2)">
                ${posterSVG(w.art, false)}
              </div>
              <div class="min-w-0 flex-1 pb-0.5 space-y-1.5">
                ${
									isMobile
										? `
                  <div class="text-xs font-medium flex items-center gap-1.5 truncate" style="color:var(--ani-text-2)">
                    <span>${w.format}</span><span>·</span><span class="tabular-nums">${w.year}</span><span>·</span><span>${w.provider}</span>
                  </div>
                  <h1 class="text-[19px] font-bold tracking-tight leading-snug line-clamp-2">${wTitle(w)}</h1>
                  <p class="text-xs truncate" style="color:var(--ani-text-3)">${w.origTitle}</p>
                `
										: `
                  <div class="flex flex-wrap items-center gap-1.5">
                    ${badge(w.format, "neutral")}
                    ${badge(String(w.year), "neutral")}
                    ${badge(w.provider, "neutral")}
                  </div>
                  <h1 class="${state.viewport === "tablet" ? "text-2xl" : "text-3xl"} font-bold tracking-tight leading-tight">${wTitle(w)}</h1>
                  <p class="text-xs truncate" style="color:var(--ani-text-3)">${w.origTitle} · ${w.airedEps}/${w.totalEps} ${state.lang === "zh" ? "话已播" : "aired"}</p>
                `
								}
              </div>
            </div>

            <!-- Action & Tracking/Subscription Dock (Explicit Viewport Modes — Zero Media-Query Leak!) -->
            ${
							isMobile
								? `
              <div class="mt-4 pt-4 border-t space-y-2.5" style="border-color:var(--ani-border)">
                <button onclick="navigate('player', { activeWorkId: '${w.id}', playerEp: ${nextEp}, playerProgress: ${w.resume ? w.resume.pct : 0} })"
                  class="ani-btn-primary w-full inline-flex items-center justify-center gap-2 min-h-11 px-4 text-sm whitespace-nowrap cursor-pointer shadow-sm">
                  ${ICONS.play} <span>${playText}</span>
                </button>
                <!-- Apple HIG Grouped 2-Row Status Panel: Tracking + Subscription -->
                <div class="ani-card-low divide-y overflow-hidden" style="border-color:var(--ani-border)">
                  <div class="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap" style="background:var(--ani-container-high);color:var(--ani-text)">
                        <span class="size-1.5 rounded-full" style="background:${w.viewingStatus === "completed" ? "var(--ani-success)" : "var(--ani-accent)"}"></span>
                        ${t(w.viewingStatus)}
                      </span>
                      <span class="text-xs font-semibold tabular-nums whitespace-nowrap">${w.watchedEps} / ${w.totalEps}</span>
                      <span class="text-xs truncate" style="color:var(--ani-text-3)">· ${w.airedEps} ${state.lang === "zh" ? "已播" : "aired"}</span>
                    </div>
                    <button onclick="getWork('${w.id}').watchedEps=Math.min(${w.totalEps}, getWork('${w.id}').watchedEps+1); showToast('${t("markedWatched")}'); render();"
                      class="ani-btn-tonal px-2.5 py-1 text-xs shrink-0 whitespace-nowrap cursor-pointer">+1</button>
                  </div>
                  ${
										w.sub
											? `
                    <button onclick="state.sheet='sub-activity';state.sheetPayload='${w.id}';render();"
                      class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs cursor-pointer transition-colors active:bg-black/[0.04]">
                      <span class="flex items-center gap-2 min-w-0">
                        <span class="shrink-0" style="color:${w.sub.state === "error" ? "var(--ani-danger)" : "var(--ani-text-2)"}">${ICONS.rss}</span>
                        <span class="font-medium truncate">${w.sub.mode === "automatic" ? t("automatic") : t("manual")} · ${w.sub.label[state.lang]}</span>
                      </span>
                      <span class="shrink-0" style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
                    </button>
                  `
											: `
                    <button onclick="showToast('${state.lang === "zh" ? "已打开订阅配置" : "Opened subscription setup"}')"
                      class="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs cursor-pointer transition-colors active:bg-black/[0.04]">
                      <span class="flex items-center gap-2" style="color:var(--ani-text-2)">
                        ${ICONS.rss} <span class="font-medium">${state.lang === "zh" ? "订阅自动下载" : "Subscribe to auto-downloads"}</span>
                      </span>
                      <span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
                    </button>
                  `
									}
                </div>
              </div>
            `
								: `
              <div class="mt-5 pt-4 border-t flex flex-wrap items-center justify-between gap-3" style="border-color:var(--ani-border)">
                <div class="flex flex-wrap items-center gap-2.5">
                  <button onclick="navigate('player', { activeWorkId: '${w.id}', playerEp: ${nextEp}, playerProgress: ${w.resume ? w.resume.pct : 0} })"
                    class="ani-btn-primary inline-flex items-center justify-center gap-2 min-h-11 px-5 text-sm whitespace-nowrap cursor-pointer shadow-sm">
                    ${ICONS.play} <span>${playText}</span>
                  </button>
                  <div class="ani-card-low inline-flex items-center gap-2.5 px-3 min-h-11">
                    <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap" style="background:var(--ani-container-high);color:var(--ani-text)">
                      <span class="size-1.5 rounded-full" style="background:${w.viewingStatus === "completed" ? "var(--ani-success)" : "var(--ani-accent)"}"></span>
                      ${t(w.viewingStatus)}
                    </span>
                    <span class="text-xs font-semibold tabular-nums whitespace-nowrap">${w.watchedEps} / ${w.totalEps}</span>
                    <button onclick="getWork('${w.id}').watchedEps=Math.min(${w.totalEps}, getWork('${w.id}').watchedEps+1); showToast('${t("markedWatched")}'); render();"
                      class="ani-btn-tonal px-2.5 py-1 text-xs whitespace-nowrap cursor-pointer">+1</button>
                  </div>
                </div>

                ${
									w.sub
										? `
                  <button onclick="state.sheet='sub-activity';state.sheetPayload='${w.id}';render();"
                    class="ani-card-low inline-flex items-center justify-between gap-3 px-3.5 min-h-11 text-xs whitespace-nowrap cursor-pointer hover:opacity-90">
                    <span class="flex items-center gap-2">
                      <span style="color:${w.sub.state === "error" ? "var(--ani-danger)" : "var(--ani-text-2)"}">${ICONS.rss}</span>
                      <span class="font-medium">${w.sub.label[state.lang]}</span>
                    </span>
                    <span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
                  </button>
                `
										: `
                  <button onclick="showToast('${state.lang === "zh" ? "已打开订阅配置" : "Opened subscription setup"}')"
                    class="ani-btn-neutral inline-flex items-center justify-center gap-2 min-h-11 px-4 text-xs whitespace-nowrap cursor-pointer">
                    ${ICONS.rss} <span>${state.lang === "zh" ? "订阅自动下载" : "Subscribe"}</span>
                  </button>
                `
								}
              </div>
            `
						}
          </div>
        </section>

        ${
					isMobile
						? `
          <!-- Mobile Segmented Tabs prevent endless scroll past synopsis/broadcast walls -->
          <div class="ani-segment w-full mb-4 grid grid-cols-3">
            <button onclick="state.detailTab='episodes';render();" class="ani-segment-btn ${state.detailTab === "episodes" ? "active" : ""}">${t("episodes")}</button>
            <button onclick="state.detailTab='info';render();" class="ani-segment-btn ${state.detailTab === "info" ? "active" : ""}">${t("scheduleInfo")}</button>
            <button onclick="state.detailTab='related';render();" class="ani-segment-btn ${state.detailTab === "related" ? "active" : ""}">${t("related")}</button>
          </div>
          ${
						state.detailTab === "episodes"
							? episodeSection
							: state.detailTab === "info"
								? infoRail
								: `
            <section class="ani-card p-4 space-y-2.5">
              ${w.related.length ? w.related.map((r) => `<div class="ani-card-low p-3 flex justify-between items-center"><div><div class="text-xs" style="color:var(--ani-text-3)">${r.type[state.lang]}</div><div class="text-sm font-medium">${r.title[state.lang]}</div></div>${ICONS.chevRight}</div>`).join("") : `<p class="text-sm" style="color:var(--ani-text-3)">—</p>`}
            </section>
          `
					}
        `
						: `
          <div class="grid items-start gap-5 ${state.viewport === "desktop" ? "grid-cols-[minmax(0,1fr)_310px]" : "grid-cols-1"}">
            ${episodeSection}
            ${infoRail}
          </div>
        `
				}
      `;
}

// 3. VIDEO PLAYER PAGE (Cinema-First Seamless Footer — Zero Abrupt Boxed Toolbar!)
function renderPlayer() {
	const w = getWork(state.activeWorkId);
	const isMobile = state.viewport === "mobile";
	const nextEp = Math.min(w.totalEps, state.playerEp + 1);
	const epLabel =
		state.lang === "zh"
			? `第 ${state.playerEp} 话`
			: `Episode ${state.playerEp}`;
	const nextEpLabel =
		state.lang === "zh" ? `第 ${nextEp} 话` : `Episode ${nextEp}`;

	return `
        ${isMobile ? `<div class="px-3 pt-2 bg-[#07080C]">${noteBanner("player")}</div>` : noteBanner("player")}

        <!-- Quiet Minimal Top Strip -->
        ${
					isMobile
						? `
          <div class="flex items-center justify-between gap-2 px-3 py-2 bg-[#07080C] text-white">
            <button onclick="navigate('detail', { activeWorkId: '${w.id}' })"
              class="inline-flex items-center gap-1.5 min-w-0 py-1 pr-2 text-xs font-medium text-white/90 cursor-pointer">
              <span class="shrink-0">${ICONS.back}</span>
              <span class="truncate">${wTitle(w)}</span>
            </button>
            <button onclick="state.sheet='player-options';render();"
              class="flex size-8 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10 cursor-pointer"
              aria-label="${t("tracksQuality")}">
              ${ICONS.more}
            </button>
          </div>
        `
						: `
          <div class="flex items-center justify-between gap-3 mb-2.5">
            <button onclick="navigate('detail', { activeWorkId: '${w.id}' })"
              class="ani-btn-ghost inline-flex items-center gap-1.5 h-8 px-2 -ml-2 text-xs font-medium cursor-pointer">
              ${ICONS.back} <span>${wTitle(w)}</span>
            </button>
            <span class="text-xs font-medium tabular-nums" style="color:var(--ani-text-3)">${epLabel} · ${w.watchedEps}/${w.totalEps}</span>
          </div>
        `
				}

        <!-- Dedicated Dark Cinema Stage (Even in Light Mode — Crisp Hairline, Whisper Shadow) -->
        <div class="relative overflow-hidden bg-[#07080C] ${isMobile ? "" : "rounded-2xl border"}" style="${isMobile ? "" : "border-color:var(--ani-border);box-shadow:var(--ani-shadow-1);"}">
          <div class="relative aspect-video w-full overflow-hidden">
            ${posterSVG(w.art, true)}
            <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/25"></div>

            <!-- Simulated Crisp ASS Subtitle -->
            <div class="absolute ${isMobile ? "bottom-12" : "bottom-14"} inset-x-4 text-center pointer-events-none">
              <span class="inline-block rounded px-2.5 py-1 ${isMobile ? "text-xs" : "text-base"} font-semibold text-white tracking-wide" style="text-shadow:0 2px 6px rgba(0,0,0,0.95);background:rgba(0,0,0,0.28)">
                ${state.lang === "zh" ? "「如果是勇者辛美尔的话，他一定会这么做的。」" : "“That’s what Himmel the Hero would have done.”"}
              </span>
            </div>

            <!-- Center Play/Pause Touch Target -->
            <button onclick="state.playerPlaying=!state.playerPlaying;render();"
              class="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex ${isMobile ? "size-12" : "size-16"} items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md border border-white/20 hover:scale-105 transition-transform cursor-pointer">
              ${state.playerPlaying ? ICONS.pause : ICONS.play}
            </button>

            <!-- Cinema Player Controls Bar -->
            <div class="absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-6 space-y-2">
              <input type="range" min="0" max="100" value="${state.playerProgress}" oninput="state.playerProgress=Number(this.value);render();"
                class="w-full h-1.5 cursor-pointer" style="accent-color:var(--ani-accent)" />
              <div class="flex items-center justify-between text-xs text-white/90 tabular-nums">
                <div class="flex items-center gap-3">
                  <button onclick="state.playerPlaying=!state.playerPlaying;render();" class="cursor-pointer">${state.playerPlaying ? ICONS.pause : ICONS.play}</button>
                  <span>14:22 / 24:05</span>
                </div>
                <div class="flex items-center gap-2">
                  <button onclick="state.sheet='player-options';render();" class="rounded px-2 py-0.5 bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer">ASS · 简中</button>
                  <button onclick="state.sheet='player-options';render();" class="rounded px-2 py-0.5 bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer">1080p</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Calm, Seamless Post-Video Strip (Zero Heavy Boxed Toolbar!) -->
        ${
					isMobile
						? `
          <div class="pb-8">
            <!-- Flush Identity & Quiet Tappable Stream Spec -->
            <div class="px-4 pt-4 pb-3 space-y-1">
              <div class="text-base font-bold leading-snug">${epLabel} · ${wTitle(w)}</div>
              <button onclick="state.sheet='player-options';render();"
                class="inline-flex items-center gap-1 text-xs cursor-pointer" style="color:var(--ani-text-3)">
                <span>Original · HEVC 10-bit · FLAC</span>
                <span>${ICONS.chevRight}</span>
              </button>
            </div>

            <!-- Lightweight Borderless 4-Action Cinema Strip (Apple TV / YouTube Pattern) -->
            <div class="grid grid-cols-4 border-y px-2 py-2" style="border-color:var(--ani-border)">
              <button onclick="state.playerMarkedWatched=!state.playerMarkedWatched; showToast('${t("markedWatched")}'); render();"
                class="flex flex-col items-center justify-center gap-1 py-2 rounded-xl cursor-pointer transition-colors"
                style="color:${state.playerMarkedWatched ? "var(--ani-success)" : "var(--ani-text-2)"}">
                ${ICONS.check}
                <span class="text-xs font-medium">${state.playerMarkedWatched ? t("watched") : state.lang === "zh" ? "标为已看" : "Watched"}</span>
              </button>
              <button onclick="state.sheet='player-options';render();"
                class="flex flex-col items-center justify-center gap-1 py-2 rounded-xl cursor-pointer transition-colors" style="color:var(--ani-text-2)">
                ${ICONS.sliders}
                <span class="text-xs font-medium">${state.lang === "zh" ? "音轨/版本" : "Tracks"}</span>
              </button>
              <button onclick="showToast('${state.lang === "zh" ? "已加入离线缓存" : "Cached offline"}')"
                class="flex flex-col items-center justify-center gap-1 py-2 rounded-xl cursor-pointer transition-colors" style="color:var(--ani-text-2)">
                ${ICONS.hardDrive}
                <span class="text-xs font-medium">${state.lang === "zh" ? "离线缓存" : "Offline"}</span>
              </button>
              <button onclick="showToast('${state.lang === "zh" ? "正在调用外部播放器" : "Opening external player"}')"
                class="flex flex-col items-center justify-center gap-1 py-2 rounded-xl cursor-pointer transition-colors" style="color:var(--ani-text-2)">
                ${ICONS.external}
                <span class="text-xs font-medium">${state.lang === "zh" ? "外部播放" : "External"}</span>
              </button>
            </div>

            <!-- Natural Flush Up-Next Row -->
            <div class="px-4 pt-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold tracking-wider" style="color:var(--ani-text-3)">${t("upNext")}</span>
                <button onclick="navigate('detail', { activeWorkId: '${w.id}', detailTab: 'episodes' })"
                  class="text-xs font-medium cursor-pointer" style="color:var(--ani-accent)">${state.lang === "zh" ? "全部剧集" : "All episodes"} ›</button>
              </div>
              <button onclick="state.playerEp=${nextEp};state.playerProgress=0;state.playerMarkedWatched=false;showToast('${state.lang === "zh" ? `已切换至第 ${nextEp} 话` : `Switched to Episode ${nextEp}`}');render();"
                class="w-full flex items-center gap-3 p-2.5 -mx-2.5 rounded-xl text-left transition-colors active:bg-black/[0.04] cursor-pointer">
                <div class="w-16 aspect-video rounded-lg overflow-hidden shrink-0 relative">
                  ${posterSVG(w.art, true)}
                  <div class="absolute inset-0 bg-black/30 flex items-center justify-center text-white">${ICONS.play}</div>
                </div>
                <div class="min-w-0 flex-1">
                  <div class="text-sm font-semibold truncate">${nextEpLabel}</div>
                  <div class="text-xs truncate" style="color:var(--ani-text-3)">1080p · ANi · 24:00</div>
                </div>
                <span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
              </button>
            </div>
          </div>
        `
						: `
          <!-- Desktop/Tablet: Single Calm Flush Bar Directly on Canvas (No Heavy Boxes) -->
          <div class="mt-3.5 px-1 flex flex-wrap items-center justify-between gap-4">
            <div class="min-w-0 space-y-1">
              <h1 class="text-base font-semibold tracking-tight truncate">${epLabel} · ${wTitle(w)}</h1>
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs" style="color:var(--ani-text-3)">
                <button onclick="state.sheet='player-options';render();" class="inline-flex items-center gap-1 hover:underline cursor-pointer" style="color:var(--ani-text-2)">
                  <span>Original · HEVC 10-bit · FLAC</span>
                  ${ICONS.chevDown}
                </button>
                <span>·</span>
                <button onclick="state.playerMarkedWatched=!state.playerMarkedWatched; showToast('${t("markedWatched")}'); render();"
                  class="inline-flex items-center gap-1 font-medium cursor-pointer transition-colors hover:underline"
                  style="color:${state.playerMarkedWatched ? "var(--ani-success)" : "var(--ani-text-2)"}">
                  ${ICONS.check}
                  <span>${state.playerMarkedWatched ? t("markedWatched") : t("markWatched")}</span>
                </button>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <button onclick="state.sheet='player-options';render();"
                class="ani-btn-ghost inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">
                ${ICONS.sliders} <span>${t("tracksQuality")}</span>
              </button>
              <button onclick="state.sheet='player-more';render();"
                class="ani-btn-ghost flex size-9 items-center justify-center cursor-pointer" aria-label="More options">
                ${ICONS.more}
              </button>
              <button onclick="state.playerEp=${nextEp};state.playerProgress=0;state.playerMarkedWatched=false;showToast('${state.lang === "zh" ? `已切换至第 ${nextEp} 话` : `Switched to Episode ${nextEp}`}');render();"
                class="ani-btn-tonal inline-flex items-center gap-1.5 h-9 px-3.5 text-xs ml-1 cursor-pointer">
                <span>${t("upNext")}: ${nextEpLabel}</span>
                ${ICONS.chevRight}
              </button>
            </div>
          </div>
        `
				}
      `;
}

// 4. HISTORY PAGE
function renderHistory() {
	const isMobile = state.viewport === "mobile";
	const groups = [
		{
			label: t("today"),
			items: [
				{
					work: WORKS[0],
					ep: 18,
					pos: "14:22",
					dur: "24:05",
					pct: 60,
					left: state.lang === "zh" ? "剩余 9 分钟" : "9m left",
					time: "21:15",
				},
				{
					work: WORKS[5],
					ep: 7,
					pos: "19:10",
					dur: "24:00",
					pct: 80,
					left: state.lang === "zh" ? "剩余 5 分钟" : "5m left",
					time: "19:40",
				},
			],
		},
		{
			label: t("yesterday"),
			items: [
				{
					work: WORKS[1],
					ep: 12,
					pos: "08:45",
					dur: "23:50",
					pct: 36,
					left: state.lang === "zh" ? "剩余 15 分钟" : "15m left",
					time: "23:02",
				},
			],
		},
		{
			label: t("earlier"),
			items: [
				{
					work: WORKS[2],
					ep: 12,
					pos: "23:40",
					dur: "23:40",
					pct: 100,
					left: t("watched"),
					time: "11-30",
				},
			],
		},
	];

	return `
        ${noteBanner("history")}
        ${
					!isMobile
						? `
          <div class="flex items-center justify-between mb-5">
            <h1 class="text-2xl font-bold tracking-tight">${t("history")}</h1>
            <button onclick="showToast('${state.lang === "zh" ? "已刷新观看记录" : "History refreshed"}')" class="ani-btn-ghost inline-flex items-center gap-1.5 h-9 px-3 text-xs cursor-pointer">${ICONS.refresh} <span>${state.lang === "zh" ? "刷新" : "Refresh"}</span></button>
          </div>
        `
						: ""
				}
        <div class="space-y-5">
          ${groups
						.map(
							(g) => `
            <section class="space-y-2">
              <h2 class="text-xs font-semibold tracking-wider px-1" style="color:var(--ani-text-3)">${g.label}</h2>
              <div class="ani-card divide-y overflow-hidden" style="border-color:var(--ani-border)">
                ${g.items
									.map(
										(it) => `
                  <div class="flex items-center gap-3.5 p-3.5 sm:px-5 transition-colors hover:bg-black/[0.02]" style="border-color:var(--ani-border)">
                    <div onclick="navigate('player', { activeWorkId:'${it.work.id}', playerEp:${it.ep}, playerProgress:${it.pct} })"
                      class="w-12 sm:w-14 shrink-0 ani-poster cursor-pointer">
                      ${posterSVG(it.work.art, false)}
                    </div>
                    <div class="min-w-0 flex-1 space-y-1.5">
                      <div class="flex items-baseline justify-between gap-2">
                        <button onclick="navigate('detail', { activeWorkId:'${it.work.id}' })" class="text-sm font-semibold truncate hover:underline text-left cursor-pointer">${wTitle(it.work)}</button>
                        <span class="text-xs tabular-nums shrink-0" style="color:var(--ani-text-3)">${it.time}</span>
                      </div>
                      <div class="text-xs flex flex-wrap items-center gap-2" style="color:var(--ani-text-2)">
                        <span class="font-medium">${state.lang === "zh" ? `第 ${it.ep} 话` : `Episode ${it.ep}`}</span>
                        <span>·</span>
                        <span class="tabular-nums">${it.pos} / ${it.dur}</span>
                        <span>·</span>
                        <span style="color:${it.pct === 100 ? "var(--ani-text-3)" : "var(--ani-accent)"}">${it.left}</span>
                      </div>
                      ${
												it.pct > 0 && it.pct < 100
													? `
                        <div class="h-1 w-full max-w-md rounded-full overflow-hidden" style="background:var(--ani-container-high)">
                          <div class="h-full rounded-full" style="width:${it.pct}%;background:var(--ani-accent)"></div>
                        </div>
                      `
													: ""
											}
                    </div>
                    <button onclick="navigate('player', { activeWorkId:'${it.work.id}', playerEp:${it.ep}, playerProgress:${it.pct === 100 ? 0 : it.pct} })"
                      class="${it.pct === 100 ? "ani-btn-neutral" : "ani-btn-accent-soft"} inline-flex items-center gap-1.5 h-9 px-3.5 text-xs shrink-0 cursor-pointer">
                      ${ICONS.play} ${!isMobile ? `<span>${it.pct === 100 ? (state.lang === "zh" ? "重看" : "Rewatch") : t("resume")}</span>` : ""}
                    </button>
                  </div>
                `,
									)
									.join("")}
              </div>
            </section>
          `,
						)
						.join("")}
        </div>
      `;
}

// 5, 6, 7. FILES HUB (Originals, Prepared Copies, Offline Cache)
function renderFilesHub() {
	const isMobile = state.viewport === "mobile";
	const sub = state.page; // files | prepared | offline

	const headerAndTabs = `
        ${noteBanner("files")}
        <div class="space-y-4 mb-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              ${!isMobile ? `<h1 class="text-2xl font-bold tracking-tight">${t("files")}</h1>` : ""}
              <p class="text-xs mt-0.5 tabular-nums" style="color:var(--ani-text-3)">
                ${
									sub === "prepared"
										? state.lang === "zh"
											? "3 个副本 · 已用 4.91 GB · 磁盘可用 412 GB"
											: "3 copies · 4.91 GB used · 412 GB free"
										: sub === "offline"
											? (
													state.lang === "zh"
														? "桌面端本地缓存 · 2 个就绪 · 1.29 GB"
														: "Desktop local cache · 2 ready · 1.29 GB"
												)
											: (
													state.lang === "zh"
														? "2 个媒体根目录 · 52 个文件"
														: "2 resource directories · 52 files"
												)
								}
              </p>
            </div>
            ${
							sub === "files"
								? `
              <button onclick="showToast('${state.lang === "zh" ? "开始扫描媒体目录..." : "Library scan started..."}')" class="ani-btn-neutral inline-flex items-center gap-1.5 h-9 px-3.5 text-xs cursor-pointer">
                ${ICONS.scan} <span>${t("scanLibrary")}</span>
              </button>
            `
								: ""
						}
          </div>

          <!-- Corrected Hierarchy: Sub-View Segmented Control BELOW Page Title -->
          <div class="ani-segment ${isMobile ? "w-full grid grid-cols-3" : ""}">
            <button onclick="navigate('files')" class="ani-segment-btn ${sub === "files" ? "active" : ""}">${t("originals")}</button>
            <button onclick="navigate('prepared')" class="ani-segment-btn ${sub === "prepared" ? "active" : ""}">${t("preparedCopies")}</button>
            <button onclick="navigate('offline')" class="ani-segment-btn ${sub === "offline" ? "active" : ""}">${t("offlineCache")}</button>
          </div>
        </div>
      `;

	if (sub === "files") {
		const dir = FILES_TREE[state.dirId] || FILES_TREE.root;
		return `
          ${headerAndTabs}
          <section class="ani-card overflow-hidden">
            <!-- Breadcrumb + Integrated Search/Sort -->
            <div class="p-3.5 sm:px-5 border-b space-y-3" style="border-color:var(--ani-border)">
              <div class="flex items-center gap-1.5 text-xs font-medium overflow-x-auto no-scrollbar">
                ${dir.crumbs
									.map(
										(c, idx) => `
                  ${idx > 0 ? `<span style="color:var(--ani-text-3)">/</span>` : ""}
                  <button onclick="state.dirId='${c.id}';render();" class="px-2 py-1 rounded-md cursor-pointer transition-colors"
                    style="${idx === dir.crumbs.length - 1 ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-3);"}">${c.label}</button>
                `,
									)
									.join("")}
              </div>
              <div class="flex flex-wrap gap-2">
                <div class="relative flex-1 min-w-[180px]">
                  <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style="color:var(--ani-text-3)">${ICONS.search}</span>
                  <input type="search" placeholder="${state.lang === "zh" ? "在此目录和子目录中搜索..." : "Search in this directory..."}" class="ani-input w-full h-9 pl-9 pr-3 text-xs" />
                </div>
                <select class="ani-input h-9 px-3 text-xs font-medium cursor-pointer">
                  <option>${state.lang === "zh" ? "名称（自然排序）" : "Name (natural)"}</option>
                  <option>${state.lang === "zh" ? "大小（从大到小）" : "Size (largest)"}</option>
                  <option>${state.lang === "zh" ? "最近修改" : "Last modified"}</option>
                </select>
              </div>
            </div>
            <ul class="divide-y" style="border-color:var(--ani-border)">
              ${dir.items
								.map(
									(it) => `
                <li class="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-5 transition-colors hover:bg-black/[0.02]" style="border-color:var(--ani-border)">
                  <div onclick="${it.kind === "dir" ? `state.dirId='${FILES_TREE[it.id] ? it.id : "dir-frieren"}';render();` : `navigate('player',{activeWorkId:'${it.workId}',playerEp:${it.ep}})`}"
                    class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                    <div class="flex size-9 shrink-0 items-center justify-center rounded-xl"
                      style="background:var(--ani-container-high);color:var(--ani-text-2)">
                      ${it.kind === "dir" ? ICONS.folder : ICONS.video}
                    </div>
                    <div class="min-w-0">
                      <div class="text-sm font-medium truncate">${it.name}</div>
                      <div class="text-xs tabular-nums" style="color:var(--ani-text-3)">${it.kind === "dir" ? it.meta[state.lang] : it.size}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    ${
											it.kind === "file"
												? `
                      ${
												!isMobile
													? badge(
															it.status === "direct"
																? state.lang === "zh"
																	? "直播"
																	: "Direct"
																: it.status === "prepared"
																	? state.lang === "zh"
																		? "已转码"
																		: "Prepared"
																	: state.lang === "zh"
																		? "需转码"
																		: "Prep",
															it.status === "needs_prep"
																? "warning"
																: "neutral",
														)
													: ""
											}
                      <button onclick="navigate('player',{activeWorkId:'${it.workId}',playerEp:${it.ep}})"
                        class="ani-btn-tonal inline-flex items-center gap-1.5 h-8 ${isMobile ? "px-2.5" : "px-3"} text-xs cursor-pointer" aria-label="${t("play")}">
                        ${ICONS.play} ${!isMobile ? `<span>${t("play")}</span>` : ""}
                      </button>
                    `
												: `<span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>`
										}
                    <button onclick="showToast('${state.lang === "zh" ? "文件操作菜单" : "File actions menu"}')" class="ani-btn-ghost flex size-8 items-center justify-center cursor-pointer">${ICONS.more}</button>
                  </div>
                </li>
              `,
								)
								.join("")}
            </ul>
          </section>
        `;
	}

	if (sub === "prepared") {
		const selCount = state.preparedSelected.length;
		return `
          ${headerAndTabs}
          <section class="ani-card overflow-hidden">
            <div class="p-3.5 sm:px-5 border-b flex flex-wrap items-center justify-between gap-2" style="border-color:var(--ani-border)">
              <div class="relative flex-1 min-w-[160px]">
                <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style="color:var(--ani-text-3)">${ICONS.search}</span>
                <input type="search" placeholder="${state.lang === "zh" ? "搜索转码副本..." : "Search prepared copies..."}" class="ani-input w-full h-9 pl-9 pr-3 text-xs" />
              </div>
              <button onclick="state.preparedSelectMode=!state.preparedSelectMode;render();"
                class="${state.preparedSelectMode ? "ani-btn-tonal" : "ani-btn-neutral"} h-9 px-3 text-xs cursor-pointer">
                ${state.preparedSelectMode ? t("done") : t("multiSelect")}
              </button>
            </div>
            <ul class="divide-y" style="border-color:var(--ani-border)">
              ${PREPARED_ITEMS.map((pm) => {
								const checked = state.preparedSelected.includes(pm.id);
								return `
                  <li class="flex items-center justify-between gap-3 px-3.5 py-3 sm:px-5" style="border-color:var(--ani-border);${state.preparedSelectMode && checked ? "background:var(--ani-nav-active);" : ""}">
                    <div class="flex items-center gap-3 min-w-0 flex-1">
                      ${
												state.preparedSelectMode
													? `
                        <input type="checkbox" ${checked ? "checked" : ""} onchange="if(this.checked){state.preparedSelected.push('${pm.id}')}else{state.preparedSelected=state.preparedSelected.filter(x=>x!=='${pm.id}')};render();"
                          class="size-4 cursor-pointer shrink-0" style="accent-color:var(--ani-accent)" />
                      `
													: ""
											}
                      <div class="min-w-0">
                        <div class="text-sm font-medium truncate">${pm.name}</div>
                        <div class="text-xs flex flex-wrap items-center gap-2 mt-0.5 tabular-nums" style="color:var(--ani-text-3)">
                          <span>${pm.size}</span><span>·</span><span>${pm.profile}</span>
                        </div>
                      </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      ${!isMobile || pm.status !== "ready" ? badge(pm.status === "ready" ? (state.lang === "zh" ? "可用" : "Ready") : state.lang === "zh" ? "原文件缺失" : "Unavailable", pm.status === "ready" ? "success" : "warning") : ""}
                      ${
												!state.preparedSelectMode && pm.status === "ready"
													? `<button onclick="navigate('player',{activeWorkId:'frieren',playerEp:18})" class="ani-btn-tonal inline-flex items-center gap-1.5 h-8 ${isMobile ? "px-2.5" : "px-3"} text-xs cursor-pointer" aria-label="${t("play")}">${ICONS.play} ${!isMobile ? `<span>${t("play")}</span>` : ""}</button>`
													: ""
											}
                      ${!state.preparedSelectMode ? `<button onclick="showToast('${state.lang === "zh" ? "副本操作：定位原文件 / 删除副本" : "Copy actions: Locate original / Delete copy"}')" class="ani-btn-ghost flex size-8 items-center justify-center cursor-pointer" aria-label="More">${ICONS.more}</button>` : ""}
                    </div>
                  </li>
                `;
							}).join("")}
            </ul>
          </section>

          <!-- Floating Contextual Batch Action Bar (M3 / Apple Photos Edit Pattern) -->
          ${
						state.preparedSelectMode
							? `
            <div class="mt-4 ani-card p-3 flex items-center justify-between gap-3 shadow-lg" style="border-color:var(--ani-accent-border)">
              <span class="text-xs font-semibold tabular-nums">${state.lang === "zh" ? `已选 ${selCount} 项` : `${selCount} selected`}</span>
              <div class="flex items-center gap-2">
                <button onclick="state.preparedSelectMode=false;render();" class="ani-btn-ghost px-3 py-1.5 text-xs cursor-pointer">${t("cancel")}</button>
                <button ${selCount === 0 ? "disabled" : ""} onclick="state.preparedSelectMode=false;state.preparedSelected=[];showToast('${state.lang === "zh" ? "已清理所选转码副本" : "Deleted selected copies"}');render();"
                  class="px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer" style="background:var(--ani-danger);color:#fff;${selCount === 0 ? "opacity:0.45;" : ""}">
                  ${t("deleteSelected")(selCount)}
                </button>
              </div>
            </div>
          `
							: ""
					}
        `;
	}

	// Offline Cache
	return `
        ${headerAndTabs}
        <section class="ani-card overflow-hidden divide-y" style="border-color:var(--ani-border)">
          <div class="p-4 sm:px-5 space-y-2">
            <div class="text-xs font-semibold" style="color:var(--ani-text-3)">${wTitle(WORKS[0])}</div>
            <div class="flex items-center justify-between gap-3 py-1.5">
              <div class="min-w-0">
                <div class="text-sm font-medium truncate">${state.lang === "zh" ? "第 18 话 · 本地离线可用" : "Episode 18 · Available offline"}</div>
                <div class="text-xs tabular-nums" style="color:var(--ani-text-3)">814 MB · ASS Subtitle cached</div>
              </div>
              <button onclick="navigate('player',{activeWorkId:'frieren',playerEp:18})" class="ani-btn-accent-soft inline-flex items-center gap-1.5 h-9 px-3.5 text-xs shrink-0 cursor-pointer">${ICONS.play} <span>${t("play")}</span></button>
            </div>
            <div class="flex items-center justify-between gap-3 py-1.5">
              <div class="min-w-0 flex-1">
                <div class="text-sm font-medium truncate">${state.lang === "zh" ? "第 19 话 · 正在缓存 64%" : "Episode 19 · Caching 64%"}</div>
                <div class="h-1.5 w-full max-w-xs rounded-full mt-1.5 overflow-hidden" style="background:var(--ani-container-high)">
                  <div class="h-full rounded-full" style="width:64%;background:var(--ani-accent)"></div>
                </div>
              </div>
              ${badge("64%", "accent")}
            </div>
          </div>
        </section>
      `;
}

// 8. REVIEW QUEUE PAGE
function renderReviewQueue() {
	const isMobile = state.viewport === "mobile";
	const rows = REVIEW_ITEMS.filter((r) => r.decision === state.reviewTab);
	return `
        ${noteBanner("review")}
        <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
          ${!isMobile ? `<h1 class="text-2xl font-bold tracking-tight">${t("review")}</h1>` : `<div class="text-xs" style="color:var(--ani-text-3)">${state.lang === "zh" ? "自动识别存疑的文件在此人工确认" : "Resolve ambiguous file matches"}</div>`}
          <button onclick="showToast('${state.lang === "zh" ? "正在重新识别 2 个待审核文件" : "Re-identifying 2 pending files"}')" class="ani-btn-neutral inline-flex items-center gap-1.5 h-9 px-3.5 text-xs cursor-pointer">
            ${ICONS.refresh} <span>${t("reidentify")}</span>
          </button>
        </div>

        <section class="ani-card overflow-hidden">
          <div class="p-3.5 sm:px-5 border-b" style="border-color:var(--ani-border)">
            <div class="ani-segment ${isMobile ? "w-full grid grid-cols-3" : ""}">
              <button onclick="state.reviewTab='pending';render();" class="ani-segment-btn ${state.reviewTab === "pending" ? "active" : ""}">${t("needsReview")} (2)</button>
              <button onclick="state.reviewTab='confirmed';render();" class="ani-segment-btn ${state.reviewTab === "confirmed" ? "active" : ""}">${t("associated")} (1)</button>
              <button onclick="state.reviewTab='rejected';render();" class="ani-segment-btn ${state.reviewTab === "rejected" ? "active" : ""}">${t("rejected")} (1)</button>
            </div>
          </div>
          <ul class="divide-y" style="border-color:var(--ani-border)">
            ${rows
							.map((r) => {
								const cand = r.suggestions[0]
									? getWork(r.suggestions[0].workId)
									: null;
								return `
                <li onclick="navigate('review-inspect', { reviewItemId: '${r.id}', reviewChosenWork: '${cand ? cand.id : ""}', reviewEvidenceOpen: false })"
                  class="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 cursor-pointer transition-colors hover:bg-black/[0.02]" style="border-color:var(--ani-border)">
                  <div class="flex items-start gap-3 min-w-0 flex-1">
                    ${
											!isMobile
												? `
                      <div class="flex size-10 shrink-0 items-center justify-center rounded-xl mt-0.5"
                        style="background:var(--ani-container-high);color:var(--ani-text-2)">
                        ${ICONS.video}
                      </div>
                    `
												: ""
										}
                    <div class="min-w-0 flex-1 space-y-1.5">
                      <div class="text-sm font-semibold break-all leading-snug">${r.file}</div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        ${r.chips.map((ch) => `<span class="rounded-md px-1.5 py-0.5 text-xs font-medium" style="background:var(--ani-container-high);color:var(--ani-text-2)">${ch}</span>`).join("")}
                      </div>
                      <div class="text-xs" style="color:var(--ani-text-2)">
                        ${cand ? `${state.lang === "zh" ? "建议匹配" : "Suggested"}: <strong style="color:var(--ani-text)">${wTitle(cand)}</strong> (${r.suggestions[0].score})` : state.lang === "zh" ? "未找到自动候选 · 需手动搜索" : "No auto candidate · Search manually"}
                      </div>
                    </div>
                  </div>
                  ${
										r.decision === "pending"
											? `
                    <span class="ani-btn-accent-soft shrink-0 inline-flex items-center gap-1 h-8 px-3 text-xs">
                      <span>${state.lang === "zh" ? "处理" : "Inspect"}</span> ${ICONS.chevRight}
                    </span>
                  `
											: `
                    <span class="shrink-0 inline-flex items-center gap-1 text-xs font-medium" style="color:var(--ani-text-3)">
                      ${!isMobile ? `<span>${state.lang === "zh" ? "查看" : "View"}</span>` : ""} ${ICONS.chevRight}
                    </span>
                  `
									}
                </li>
              `;
							})
							.join("")}
          </ul>
        </section>
      `;
}

// 9. REVIEW INSPECTOR PAGE (Focused Header + Mobile Evidence Collapse!)
function renderReviewInspector() {
	const item =
		REVIEW_ITEMS.find((r) => r.id === state.reviewItemId) || REVIEW_ITEMS[0];
	const isMobile = state.viewport === "mobile";
	const chosen = state.reviewChosenWork
		? getWork(state.reviewChosenWork)
		: null;

	const evidenceCard = `
        <div class="ani-card-low p-4 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider" style="color:var(--ani-text-3)">${t("evidence")}</span>
            ${badge(t("needsReview"), "warning")}
          </div>
          <div class="text-xs break-all" style="color:var(--ani-text-2)">${item.path}</div>
          <div class="flex flex-wrap gap-1.5">
            ${item.chips.map((c) => badge(c, "neutral")).join("")}
          </div>
          <div class="pt-2 border-t flex gap-2" style="border-color:var(--ani-border)">
            <button onclick="showToast('${state.lang === "zh" ? "已触发重新识别" : "Re-identification triggered"}')" class="ani-btn-neutral flex-1 h-8 text-xs cursor-pointer">${t("reidentify")}</button>
            <button onclick="navigate('review');showToast('${state.lang === "zh" ? "已忽略该文件" : "File rejected"}')" class="ani-btn-ghost h-8 px-3 text-xs cursor-pointer" style="color:var(--ani-danger)">${t("rejectRes")}</button>
          </div>
        </div>
      `;

	return `
        ${noteBanner("review")}
        <!-- Focused File-Identity Inspector Header (NOT Generic List Header!) -->
        <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div class="flex items-center gap-2.5 min-w-0">
            <button onclick="navigate('review')" class="ani-btn-neutral flex size-9 shrink-0 items-center justify-center rounded-full cursor-pointer">${ICONS.back}</button>
            <div class="min-w-0">
              <h1 class="text-base sm:text-xl font-bold truncate">${item.file}</h1>
              <p class="text-xs truncate" style="color:var(--ani-text-3)">${item.path}</p>
            </div>
          </div>
          ${!isMobile ? badge(t("needsReview"), "warning") : ""}
        </div>

        ${
					isMobile
						? `
          <!-- Mobile Priority Fix: Collapsible Evidence Bar so Step 1 sits immediately above the fold -->
          <div class="mb-4">
            <button onclick="state.reviewEvidenceOpen=!state.reviewEvidenceOpen;render();"
              class="ani-card-low w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer">
              <span class="flex items-center gap-2">
                ${badge(item.chips[0] || "File", "warning")}
                <span>${state.reviewEvidenceOpen ? t("hideEvidence") : t("showEvidence")}</span>
              </span>
              <span>${ICONS.chevDown}</span>
            </button>
            ${state.reviewEvidenceOpen ? `<div class="mt-2">${evidenceCard}</div>` : ""}
          </div>
        `
						: ""
				}

        <div class="grid items-start gap-5 ${state.viewport === "desktop" ? "grid-cols-[280px_minmax(0,1fr)]" : "grid-cols-1"}">
          ${state.viewport === "desktop" ? `<aside class="sticky top-6">${evidenceCard}</aside>` : ""}

          <!-- 3-Step Guided Flow -->
          <div class="space-y-4">
            <!-- Step 1 -->
            <section class="ani-card ${isMobile ? "p-4" : "p-5"} space-y-3.5">
              <div class="flex items-center gap-2.5">
                <span class="flex size-6 items-center justify-center rounded-full text-xs font-bold" style="background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg)">1</span>
                <h2 class="${isMobile ? "text-sm" : "text-base"} font-semibold">${t("step1")}</h2>
              </div>
              <div class="flex gap-2">
                <input type="search" placeholder="${t("searchMeta")}" class="ani-input flex-1 h-9 px-3 text-xs" />
                <button onclick="showToast('${state.lang === "zh" ? "元数据搜索完成" : "Metadata search complete"}')" class="ani-btn-tonal h-9 px-3.5 text-xs cursor-pointer">${t("searchBtn")}</button>
              </div>
              <div class="grid gap-2.5 ${isMobile ? "grid-cols-1" : "grid-cols-2"}">
                ${[WORKS[0], WORKS[1]]
									.map((cw) => {
										const active = state.reviewChosenWork === cw.id;
										return `
                    <button onclick="state.reviewChosenWork='${cw.id}';render();"
                      class="flex items-center gap-3 p-2.5 rounded-xl text-left transition-all cursor-pointer"
                      style="border:1.5px solid ${active ? "var(--ani-accent)" : "var(--ani-border)"};background:${active ? "var(--ani-nav-active)" : "var(--ani-container-low)"};">
                      <div class="w-10 shrink-0 ani-poster">${posterSVG(cw.art, false)}</div>
                      <div class="min-w-0 flex-1">
                        <div class="text-sm font-semibold truncate">${wTitle(cw)}</div>
                        <div class="text-xs" style="color:var(--ani-text-3)">${cw.format} · ${cw.year} · ${cw.totalEps} eps</div>
                      </div>
                      ${active ? `<span style="color:var(--ani-accent)">${ICONS.check}</span>` : ""}
                    </button>
                  `;
									})
									.join("")}
              </div>
            </section>

            <!-- Step 2 -->
            <section class="ani-card ${isMobile ? "p-4" : "p-5"} space-y-3.5" style="${!chosen ? "opacity:0.55;" : ""}">
              <div class="flex items-center gap-2.5">
                <span class="flex size-6 items-center justify-center rounded-full text-xs font-bold"
                  style="${chosen ? "background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg);" : "background:var(--ani-container-high);color:var(--ani-text-3);"}">2</span>
                <h2 class="${isMobile ? "text-sm" : "text-base"} font-semibold">${t("step2")}</h2>
              </div>
              ${
								chosen
									? `
                <div class="grid gap-3 ${isMobile ? "grid-cols-1" : "grid-cols-2"}">
                  <label class="space-y-1 text-xs font-medium block">
                    <span style="color:var(--ani-text-2)">${state.lang === "zh" ? "类型" : "Kind"}</span>
                    <select class="ani-input w-full h-9 px-3 text-xs"><option>${t("regular")}</option><option>${t("specials")}</option></select>
                  </label>
                  <label class="space-y-1 text-xs font-medium block">
                    <span style="color:var(--ani-text-2)">${state.lang === "zh" ? "集数" : "Episode number"}</span>
                    <input type="number" value="19" class="ani-input w-full h-9 px-3 text-xs tabular-nums" />
                  </label>
                </div>
                <div class="ani-card-low p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div class="text-xs">
                    <div style="color:var(--ani-text-3)">${t("step3")}</div>
                    <div class="text-sm font-semibold mt-0.5">${wTitle(chosen)} · ${state.lang === "zh" ? "第 19 话" : "Episode 19"}</div>
                  </div>
                  <button onclick="navigate('review');showToast('${state.lang === "zh" ? "已确认关联并加入番剧库" : "Association confirmed"}')"
                    class="ani-btn-primary ${isMobile ? "w-full min-h-11" : "h-10 px-5"} text-xs cursor-pointer shadow-sm">${t("confirmAssoc")}</button>
                </div>
              `
									: `<p class="text-xs" style="color:var(--ani-text-3)">${state.lang === "zh" ? "请先在上方选择目标番剧" : "Select a work above first"}</p>`
							}
            </section>
          </div>
        </div>
      `;
}

// 10. SUBSCRIPTIONS PAGE
function renderSubscriptions() {
	const isMobile = state.viewport === "mobile";
	const subs = WORKS.filter((w) => w.sub).filter((w) => {
		if (state.subType !== "all" && w.sub.mode !== state.subType) return false;
		if (state.subAttentionOnly && w.sub.state !== "error") return false;
		return true;
	});

	return `
        ${noteBanner("subscriptions")}
        ${
					!isMobile
						? `
          <div class="flex items-center justify-between mb-4">
            <h1 class="text-2xl font-bold tracking-tight">${t("subscriptions")}</h1>
          </div>
        `
						: ""
				}

        <!-- Calm Automation Health Strip (Single Settings Entry — No Duplicate Header Button) -->
        <div class="ani-card px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 text-xs font-medium">
            <span class="size-2.5 rounded-full shrink-0" style="background:var(--ani-success);box-shadow:0 0 0 4px var(--ani-success-soft)"></span>
            <span>${t("autoHealth")}</span>
          </div>
          <button onclick="navigate('settings', { settingsSection: 'downloads', mobileSettingsDrilled: true })" class="ani-btn-neutral inline-flex items-center gap-1.5 h-8 px-3 text-xs cursor-pointer">${ICONS.settings} <span>${t("autoConfig")}</span></button>
        </div>

        <!-- Unified Inventory Panel -->
        <section class="ani-card overflow-hidden">
          <div class="p-3.5 sm:px-5 border-b flex flex-wrap items-center gap-2.5" style="border-color:var(--ani-border)">
            <div class="relative flex-1 min-w-[180px]">
              <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style="color:var(--ani-text-3)">${ICONS.search}</span>
              <input type="search" placeholder="${t("searchTitles")}" class="ani-input w-full h-9 pl-9 pr-3 text-xs" />
            </div>
            <div class="ani-segment">
              <button onclick="state.subType='all';render();" class="ani-segment-btn ${state.subType === "all" ? "active" : ""}">${t("all")}</button>
              <button onclick="state.subType='automatic';render();" class="ani-segment-btn ${state.subType === "automatic" ? "active" : ""}">${t("automatic")}</button>
              <button onclick="state.subType='manual';render();" class="ani-segment-btn ${state.subType === "manual" ? "active" : ""}">${t("manual")}</button>
            </div>
            <button onclick="state.subAttentionOnly=!state.subAttentionOnly;render();"
              class="inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors"
              style="${state.subAttentionOnly ? "background:var(--ani-danger);color:#fff;" : "background:var(--ani-container-high);color:var(--ani-text-2);"}">
              <span style="color:${state.subAttentionOnly ? "#fff" : "var(--ani-danger)"}">${ICONS.alert}</span> <span>${t("onlyAttention")} (1)</span>
            </button>
          </div>

          <ul class="divide-y" style="border-color:var(--ani-border)">
            ${subs
							.map((w) => {
								const tone =
									w.sub.state === "error"
										? "danger"
										: w.sub.state === "completed"
											? "success"
											: "neutral";
								return `
                <li class="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5" style="border-color:var(--ani-border)">
                  <div onclick="navigate('detail', { activeWorkId:'${w.id}' })" class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                    <div class="w-10 shrink-0 ani-poster">${posterSVG(w.art, false)}</div>
                    <div class="min-w-0">
                      <div class="text-sm font-semibold truncate hover:underline">${wTitle(w)}</div>
                      <div class="text-xs flex flex-wrap items-center gap-1.5 mt-0.5" style="color:var(--ani-text-3)">
                        <span>${w.sub.mode === "automatic" ? t("automatic") : t("manual")}</span>
                        <span>·</span>
                        <span>Ep ${w.sub.startEp}+</span>
                        <span>·</span>
                        <span class="truncate">${w.sub.source}</span>
                      </div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0 ${isMobile ? "w-full justify-between pt-1" : ""}">
                    ${badge(w.sub.label[state.lang], tone)}
                    <div class="flex items-center gap-1.5">
                      ${
												w.sub.state === "error"
													? `
                        <button onclick="showToast('${state.lang === "zh" ? "正在重试连接订阅源..." : "Retrying feed connection..."}')" class="ani-btn-danger-soft inline-flex items-center gap-1.5 h-8 px-3 text-xs cursor-pointer">${ICONS.refresh} <span>${state.lang === "zh" ? "重试" : "Retry"}</span></button>
                      `
													: ""
											}
                      <button onclick="state.sheet='sub-activity';state.sheetPayload='${w.id}';render();" class="${w.sub.state === "error" || !isMobile ? "ani-btn-ghost" : "ani-btn-neutral"} h-8 px-2.5 text-xs cursor-pointer">${t("activity")}</button>
                      <button onclick="showToast('${state.lang === "zh" ? "已触发立即检查更新" : "Checking feed updates..."}')" class="ani-btn-ghost flex size-8 items-center justify-center cursor-pointer">${ICONS.more}</button>
                    </div>
                  </div>
                </li>
              `;
							})
							.join("")}
          </ul>
        </section>
      `;
}

// 11. SETTINGS PAGE (Desktop Grouped Cards + Mobile Apple HIG Drill-Down!)
function renderSettings() {
	const isMobile = state.viewport === "mobile";
	const cats = [
		{ id: "library", icon: ICONS.folder },
		{ id: "playback", icon: ICONS.play },
		{ id: "downloads", icon: ICONS.download },
		{ id: "account", icon: ICONS.user },
		{ id: "desktop", icon: ICONS.monitor },
		{ id: "about", icon: ICONS.info },
	];

	function switchRow(key, label, desc) {
		const on = state.settingsSwitches[key];
		return `
          <div class="flex items-center justify-between gap-4 py-3.5">
            <div class="min-w-0">
              <div class="text-sm font-medium">${label}</div>
              <div class="text-xs mt-0.5" style="color:var(--ani-text-3)">${desc}</div>
            </div>
            <button role="switch" aria-checked="${on}" data-on="${on}" onclick="state.settingsSwitches.${key}=!state.settingsSwitches.${key};showToast('${state.lang === "zh" ? "设置已即时保存" : "Preference saved"}');render();" class="ani-switch"></button>
          </div>
        `;
	}

	function renderSectionBody(sec) {
		if (sec === "library") {
			return `
            <div class="space-y-4">
              <section class="ani-card p-4 sm:p-5 space-y-4">
                <div>
                  <h2 class="text-base font-semibold">${state.lang === "zh" ? "元数据与标题显示" : "Metadata & Titles"}</h2>
                  <p class="text-xs mt-0.5" style="color:var(--ani-text-3)">${state.lang === "zh" ? "选择新作品搜索与自动识别使用的元数据源" : "Default provider for searches and automatic matching"}</p>
                </div>
                <div class="grid gap-3.5 ${isMobile ? "grid-cols-1" : "grid-cols-2"}">
                  <label class="block space-y-1.5 text-xs font-medium">
                    <span style="color:var(--ani-text-2)">${state.lang === "zh" ? "默认元数据源" : "Default provider"}</span>
                    <select onchange="showToast('${state.lang === "zh" ? "已切换元数据源" : "Provider updated"}')" class="ani-input w-full h-10 px-3 text-sm cursor-pointer">
                      <option>AniList</option><option>Bangumi</option>
                    </select>
                  </label>
                  <label class="block space-y-1.5 text-xs font-medium">
                    <span style="color:var(--ani-text-2)">${state.lang === "zh" ? "标题显示语言" : "Title language"}</span>
                    <select onchange="showToast('${state.lang === "zh" ? "已更新标题偏好" : "Title preference saved"}')" class="ani-input w-full h-10 px-3 text-sm cursor-pointer">
                      <option>${state.lang === "zh" ? "中文优先" : "Chinese"}</option><option>Original</option><option>English</option><option>Romaji</option>
                    </select>
                  </label>
                </div>
              </section>
              <section class="ani-card p-4 sm:p-5 space-y-3.5">
                <div>
                  <h2 class="text-base font-semibold">${state.lang === "zh" ? "媒体资源目录" : "Resource directories"}</h2>
                  <p class="text-xs mt-0.5" style="color:var(--ani-text-3)">${state.lang === "zh" ? "保存变更后将自动触发增量扫描" : "Saving directories triggers a library scan"}</p>
                </div>
                <div class="space-y-2">
                  <div class="flex gap-2">
                    <input value="${state.dirPath1.replace(/"/g, "&quot;")}" oninput="markDirsDirty('dirPath1', this.value)" class="ani-input flex-1 h-10 px-3 text-sm font-mono" />
                    <button onclick="state.dirsDirty=true;showToast('${state.lang === "zh" ? "已标记移除，保存后生效" : "Marked for removal"}');render();" class="ani-btn-ghost px-3 text-xs cursor-pointer" style="color:var(--ani-danger)">${ICONS.trash}</button>
                  </div>
                  <div class="flex gap-2">
                    <input value="${state.dirPathNew.replace(/"/g, "&quot;")}" placeholder="/path/to/media" oninput="markDirsDirty('dirPathNew', this.value)" class="ani-input flex-1 h-10 px-3 text-sm font-mono" />
                    <button onclick="state.dirsDirty=true;showToast('${state.lang === "zh" ? "已添加目录草稿，请保存生效" : "Directory added to draft"}');render();" class="ani-btn-neutral px-3 text-xs cursor-pointer">+ Add</button>
                  </div>
                </div>
                <div class="pt-2 flex items-center justify-between gap-3">
                  <span id="ani-dirs-status" class="text-xs" style="color:var(--ani-text-3)">${state.dirsDirty ? (state.lang === "zh" ? "有未保存的目录变更" : "Unsaved directory changes") : state.lang === "zh" ? "目录配置已同步" : "Directories up to date"}</span>
                  <button id="ani-dirs-save" ${state.dirsDirty ? "" : "disabled"} onclick="state.dirsDirty=false;showToast('${state.lang === "zh" ? "目录已保存，开始扫描" : "Directories saved & scanning"}');render();" class="${state.dirsDirty ? "ani-btn-primary" : "ani-btn-neutral"} h-9 px-4 text-xs cursor-pointer">${state.dirsDirty ? (state.lang === "zh" ? "保存并扫描" : "Save & scan") : t("save")}</button>
                </div>
              </section>
            </div>
          `;
		}
		if (sec === "downloads") {
			return `
            <div class="space-y-4">
              <section class="ani-card px-4 sm:px-5 divide-y" style="border-color:var(--ani-border)">
                ${switchRow("autoWatch", state.lang === "zh" ? "追番自动订阅" : "Watching automation", state.lang === "zh" ? "自动为“在看”列表中的新番匹配并订阅下载源" : "Automatically discover and download episodes for works in Watching")}
                ${switchRow("autoPrep", state.lang === "zh" ? "入库后自动准备兼容副本" : "Auto-prepare compatible copy", state.lang === "zh" ? "当浏览器无法直接播放 HEVC/FLAC 时在后台转码" : "Transcode incompatible files in the background after import")}
              </section>
              <section class="ani-card p-4 sm:p-5 space-y-3">
                <div class="flex items-center justify-between">
                  <h2 class="text-base font-semibold">qBittorrent WebUI</h2>
                  ${badge(state.lang === "zh" ? "已连通" : "Connected", "success")}
                </div>
                <input value="http://192.168.1.10:8080" class="ani-input w-full h-10 px-3 text-sm font-mono" />
              </section>
            </div>
          `;
		}
		return `
          <section class="ani-card px-4 sm:px-5 divide-y" style="border-color:var(--ani-border)">
            ${switchRow("tray", state.lang === "zh" ? "最小化至系统托盘" : "Keep running in tray", state.lang === "zh" ? "关闭主窗口后继续在后台同步订阅与离线缓存" : "Keep background sync and offline cache active when window closes")}
            ${switchRow("wakeLock", state.lang === "zh" ? "播放时阻止系统休眠" : "Prevent sleep during playback", state.lang === "zh" ? "内置播放器运行期间保持屏幕常亮" : "Keep display awake during built-in playback")}
            <div class="py-3.5 flex items-center justify-between">
              <div>
                <div class="text-sm font-medium">${state.lang === "zh" ? "预览登录与服务器切换界面" : "Preview Sign-in Screen"}</div>
                <div class="text-xs" style="color:var(--ani-text-3)">/login</div>
              </div>
              <button onclick="navigate('login')" class="ani-btn-neutral h-8 px-3 text-xs cursor-pointer">${t("login")} →</button>
            </div>
          </section>
        `;
	}

	// MOBILE: iOS-Style Grouped List Drill-Down (Zero unlabeled icon rows!)
	if (isMobile) {
		if (!state.mobileSettingsDrilled) {
			return `
            ${noteBanner("settings")}
            <!-- Quick Appearance & Language Card (moved out of top bar!) -->
            <section class="ani-card px-4 divide-y mb-4" style="border-color:var(--ani-border)">
              <div class="flex items-center justify-between py-3">
                <span class="text-sm font-medium">${state.lang === "zh" ? "主题外观" : "Appearance"}</span>
                <div class="ani-segment">
                  <button onclick="state.theme='light';render();" class="ani-segment-btn ${state.theme === "light" ? "active" : ""}">${ICONS.sun}</button>
                  <button onclick="state.theme='dark';render();" class="ani-segment-btn ${state.theme === "dark" ? "active" : ""}">${ICONS.moon}</button>
                </div>
              </div>
              <div class="flex items-center justify-between py-3">
                <span class="text-sm font-medium">${state.lang === "zh" ? "界面语言" : "Language"}</span>
                <div class="ani-segment">
                  <button onclick="state.lang='zh';render();" class="ani-segment-btn ${state.lang === "zh" ? "active" : ""}">中文</button>
                  <button onclick="state.lang='en';render();" class="ani-segment-btn ${state.lang === "en" ? "active" : ""}">EN</button>
                </div>
              </div>
            </section>

            <!-- Grouped Category Index -->
            <section class="ani-card divide-y overflow-hidden" style="border-color:var(--ani-border)">
              ${cats
								.map(
									(c) => `
                <button onclick="state.settingsSection='${c.id}';state.mobileSettingsDrilled=true;render();"
                  class="w-full flex items-center gap-3.5 px-4 py-3.5 text-left transition-colors active:bg-black/[0.04] cursor-pointer" style="border-color:var(--ani-border)">
                  <span class="flex size-9 shrink-0 items-center justify-center rounded-xl" style="background:var(--ani-container-high);color:var(--ani-text)">${c.icon}</span>
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-semibold">${t("settingsTitles")[c.id]}</div>
                    <div class="text-xs truncate" style="color:var(--ani-text-3)">${t("settingsSub")[c.id]}</div>
                  </div>
                  <span style="color:var(--ani-text-3)">${ICONS.chevRight}</span>
                </button>
              `,
								)
								.join("")}
            </section>
          `;
		}
		// Mobile drilled sub-view
		return `
          ${noteBanner("settings")}
          <div class="flex items-center gap-2 mb-4">
            <button onclick="state.mobileSettingsDrilled=false;render();" class="ani-btn-neutral inline-flex items-center gap-1 h-9 px-3 rounded-full text-xs cursor-pointer">
              ${ICONS.back} <span>${t("settings")}</span>
            </button>
            <h2 class="text-base font-bold">${t("settingsTitles")[state.settingsSection]}</h2>
          </div>
          ${renderSectionBody(state.settingsSection)}
        `;
	}

	// DESKTOP / TABLET: Split View with Labeled Sticky Category Rail + Elevated Grouped Cards
	return `
        ${noteBanner("settings")}
        <h1 class="text-2xl font-bold tracking-tight mb-5">${t("settings")}</h1>
        <div class="grid items-start gap-6 ${state.viewport === "desktop" ? "grid-cols-[220px_minmax(0,1fr)]" : "grid-cols-[180px_minmax(0,1fr)]"}">
          <nav class="ani-card p-2 space-y-1 sticky top-6">
            ${cats
							.map((c) => {
								const active = state.settingsSection === c.id;
								return `
                <button onclick="state.settingsSection='${c.id}';render();"
                  class="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer"
                  style="${active ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-2);"}">
                  <span style="${active ? "color:var(--ani-accent);" : ""}">${c.icon}</span> <span>${t("settingsTitles")[c.id]}</span>
                </button>
              `;
							})
							.join("")}
          </nav>
          <div class="max-w-3xl">
            ${renderSectionBody(state.settingsSection)}
          </div>
        </div>
      `;
}

// 12. LOGIN PAGE
function renderLogin() {
	return `
        <div class="min-h-[640px] flex flex-col items-center justify-center p-5 relative overflow-hidden">
          <div class="w-full max-w-sm relative z-10">
            ${noteBanner("login")}
            <div class="ani-card p-6 sm:p-7 space-y-5">
              <div class="text-center space-y-2">
                <div class="mx-auto flex size-12 items-center justify-center rounded-2xl shadow-sm" style="background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg)">
                  ${ICONS.library}
                </div>
                <h1 class="text-xl font-bold tracking-tight">${t("signInTitle")}</h1>
                <p class="text-xs" style="color:var(--ani-text-3)">${t("signInSub")}</p>
              </div>

              <div class="ani-segment w-full grid grid-cols-2">
                <button onclick="state.loginMode='remote';render();" class="ani-segment-btn ${state.loginMode === "remote" ? "active" : ""}">${t("serverModeRemote")}</button>
                <button onclick="state.loginMode='local';render();" class="ani-segment-btn ${state.loginMode === "local" ? "active" : ""}">${t("serverModeLocal")}</button>
              </div>

              <div class="space-y-3.5">
                ${
									state.loginMode === "remote"
										? `
                  <label class="block space-y-1.5 text-xs font-medium">
                    <span style="color:var(--ani-text-2)">Server URL</span>
                    <input value="https://anishelf.home.arpa" class="ani-input w-full h-11 px-3.5 text-sm font-mono" />
                  </label>
                `
										: ""
								}
                <label class="block space-y-1.5 text-xs font-medium">
                  <span style="color:var(--ani-text-2)">${t("password")}</span>
                  <input type="password" value="••••••••••••" class="ani-input w-full h-11 px-3.5 text-sm" />
                </label>
              </div>

              <button onclick="navigate('library');showToast('${state.lang === "zh" ? "欢迎回到 Anishelf" : "Signed in successfully"}')"
                class="ani-btn-primary w-full h-11 text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm">
                ${ICONS.lock} <span>${t("signInBtn")}</span>
              </button>

              <div class="pt-2 border-t flex items-center justify-between text-xs" style="border-color:var(--ani-border)">
                <button onclick="navigate('offline')" class="font-medium hover:underline cursor-pointer" style="color:var(--ani-accent)">${t("offlineCache")} →</button>
                <button onclick="state.theme=state.theme==='dark'?'light':'dark';render();" class="ani-btn-ghost px-2 py-1 text-xs cursor-pointer">${state.theme === "dark" ? ICONS.sun : ICONS.moon}</button>
              </div>
            </div>
          </div>
        </div>
      `;
}

// =========================================================================
// Modal / Bottom Sheet Renderer (Adaptive: Bottom Sheet on Mobile, Dialog on Desktop)
// =========================================================================
function renderSheet() {
	if (!state.sheet) return "";
	const isMobile = state.viewport === "mobile";
	let title = "";
	let body = "";

	if (state.sheet === "filters") {
		title = t("filters");
		body = `
          <div class="space-y-4">
            <div class="space-y-1.5">
              <div class="text-xs font-semibold" style="color:var(--ani-text-2)">${state.lang === "zh" ? "范围" : "Scope"}</div>
              <div class="ani-segment w-full grid grid-cols-2">
                <button onclick="state.scope='local';render();" class="ani-segment-btn ${state.scope === "local" ? "active" : ""}">${t("local")}</button>
                <button onclick="state.scope='all';render();" class="ani-segment-btn ${state.scope === "all" ? "active" : ""}">${t("all")}</button>
              </div>
            </div>
            <div class="space-y-1.5">
              <div class="text-xs font-semibold" style="color:var(--ani-text-2)">${state.lang === "zh" ? "追番状态" : "Viewing status"}</div>
              <div class="flex flex-wrap gap-2">
                ${["all", "watching", "completed", "planned"]
									.map(
										(k) => `
                  <button onclick="state.statusChip='${k}';render();" class="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                    style="${state.statusChip === k ? "background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg);" : "background:var(--ani-container-high);color:var(--ani-text-2);"}">${t(k)}</button>
                `,
									)
									.join("")}
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <label class="space-y-1 text-xs font-medium"><span style="color:var(--ani-text-2)">${state.lang === "zh" ? "类型" : "Format"}</span>
                <select class="ani-input w-full h-10 px-3 text-xs"><option>${t("all")}</option><option>TV</option><option>MOVIE</option><option>OVA</option></select>
              </label>
              <label class="space-y-1 text-xs font-medium"><span style="color:var(--ani-text-2)">${state.lang === "zh" ? "年份" : "Year"}</span>
                <input type="number" placeholder="2025" class="ani-input w-full h-10 px-3 text-xs" />
              </label>
            </div>
            <div class="flex gap-2 pt-2">
              <button onclick="state.scope='local';state.statusChip='all';state.sheet=null;render();" class="ani-btn-neutral flex-1 h-10 text-xs cursor-pointer">${t("reset")}</button>
              <button onclick="state.sheet=null;render();" class="ani-btn-primary flex-1 h-10 text-xs cursor-pointer">${t("apply")}</button>
            </div>
          </div>
        `;
	} else if (state.sheet === "sort") {
		title = t("sort");
		body = `
          <div class="space-y-1.5">
            ${[
							["priority", t("sortPriority")],
							["recent", t("sortRecent")],
							["title", t("sortTitle")],
						]
							.map(
								([k, lbl]) => `
              <button onclick="state.sort='${k}';state.sheet=null;render();"
                class="w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium cursor-pointer"
                style="${state.sort === k ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-2);"}">
                <span>${lbl}</span>
                ${state.sort === k ? `<span style="color:var(--ani-accent)">${ICONS.check}</span>` : ""}
              </button>
            `,
							)
							.join("")}
          </div>
        `;
	} else if (state.sheet === "player-options") {
		title = t("tracksQuality");
		body = `
          <div class="space-y-4">
            <div class="space-y-2">
              <div class="text-xs font-semibold" style="color:var(--ani-text-3)">${state.lang === "zh" ? "播放版本" : "Playback version"}</div>
              <div class="space-y-1.5">
                <div class="p-3 rounded-xl flex items-center justify-between" style="background:var(--ani-nav-active);border:1.5px solid var(--ani-accent)">
                  <div><div class="text-sm font-semibold">Original · HEVC 10-bit</div><div class="text-xs" style="color:var(--ani-text-2)">1080p · Direct Play · FLAC 2.0</div></div>
                  <span style="color:var(--ani-accent)">${ICONS.check}</span>
                </div>
                <div class="ani-card-low p-3 flex items-center justify-between">
                  <div><div class="text-sm font-medium">Prepared · H.264 1080p</div><div class="text-xs" style="color:var(--ani-text-3)">AAC 256kbps · 920 MB</div></div>
                </div>
              </div>
            </div>
            <div class="space-y-2">
              <div class="text-xs font-semibold" style="color:var(--ani-text-3)">${state.lang === "zh" ? "字幕轨道" : "Subtitles"}</div>
              <div class="flex flex-wrap gap-2">
                <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg)">简日双语 (ASS)</span> ${badge("繁中 (ASS)", "neutral")} ${badge("English", "neutral")}
              </div>
            </div>
          </div>
        `;
	} else if (state.sheet === "player-more") {
		title = state.lang === "zh" ? "更多播放操作" : "Playback actions";
		body = `
          <div class="space-y-1.5">
            <button onclick="state.sheet=null;showToast('${state.lang === "zh" ? "已加入离线缓存队列" : "Added to offline cache"}')" class="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium hover:bg-black/[0.04] cursor-pointer text-left">
              ${ICONS.hardDrive} <span>${t("offlineCache")}</span>
            </button>
            <button onclick="state.sheet=null;showToast('${state.lang === "zh" ? "正在调用 MPV 播放" : "Launching external player"}')" class="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium hover:bg-black/[0.04] cursor-pointer text-left">
              ${ICONS.external} <span>${t("externalPlayer")}</span>
            </button>
            <button onclick="state.sheet=null;showToast('${state.lang === "zh" ? "正在重新加载播放流" : "Reloading playback stream"}')" class="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium hover:bg-black/[0.04] cursor-pointer text-left">
              ${ICONS.refresh} <span>${state.lang === "zh" ? "重试播放" : "Retry playback"}</span>
            </button>
          </div>
        `;
	} else if (state.sheet === "sub-activity") {
		const w = getWork(state.sheetPayload || "frieren");
		title = `${wTitle(w)} · ${t("activity")}`;
		body = `
          <div class="space-y-3.5">
            <div class="ani-card-low p-3.5 flex items-center justify-between">
              <div>
                <div class="text-xs" style="color:var(--ani-text-3)">${w.sub?.source || "Mikan"}</div>
                <div class="text-sm font-semibold mt-0.5">${w.sub?.label[state.lang] || ""}</div>
              </div>
              ${badge(w.sub?.state === "error" ? "Retry" : "Active", w.sub?.state === "error" ? "danger" : "success")}
            </div>
            <div class="text-xs space-y-2" style="color:var(--ani-text-2)">
              <div class="flex justify-between"><span>${state.lang === "zh" ? "上次检查" : "Last checked"}</span><span class="tabular-nums font-medium">21:30</span></div>
              <div class="flex justify-between"><span>${state.lang === "zh" ? "下次计划检查" : "Next check"}</span><span class="tabular-nums font-medium">${w.sub?.nextCheck || "—"}</span></div>
              <div class="flex justify-between"><span>${state.lang === "zh" ? "起始集数" : "Start episode"}</span><span class="tabular-nums font-medium">Ep ${w.sub?.startEp || 1}</span></div>
            </div>
            <button onclick="state.sheet=null;showToast('${state.lang === "zh" ? "已重新检查订阅源" : "Checked subscription source"}')" class="ani-btn-primary w-full h-10 text-xs cursor-pointer">
              ${state.lang === "zh" ? "立即检查更新" : "Check now"}
            </button>
          </div>
        `;
	} else if (state.sheet === "prep-queue") {
		title =
			state.lang === "zh" ? "后台媒体准备任务" : "Media preparation tasks";
		body = `
          <div class="space-y-3">
            <div class="ani-card-low p-3.5 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold truncate">[ANi] Frieren - 19 [HEVC].mkv</span>
                ${badge("68%", "accent")}
              </div>
              <div class="h-1.5 rounded-full overflow-hidden" style="background:var(--ani-container-high)">
                <div class="h-full rounded-full" style="width:68%;background:var(--ani-accent)"></div>
              </div>
              <div class="text-xs" style="color:var(--ani-text-3)">H.264 1080p · AAC · Hardware VAAPI</div>
            </div>
          </div>
        `;
	}

	return `
        <div onclick="state.sheet=null;render();" class="absolute inset-0 z-40 flex ${isMobile ? "items-end" : "items-center justify-center p-4"} bg-black/45 backdrop-blur-[2px]">
          <div onclick="event.stopPropagation();" class="anim-sheet w-full ${isMobile ? "rounded-t-[22px] pb-6" : "max-w-md rounded-2xl"} p-5 shadow-2xl border"
            style="background:var(--ani-overlay);backdrop-filter:blur(24px);border-color:var(--ani-border-strong);box-shadow:var(--ani-shadow-3)">
            ${isMobile ? `<div class="mx-auto mb-3 h-1 w-10 rounded-full" style="background:var(--ani-border-strong)"></div>` : ""}
            <div class="flex items-center justify-between gap-2 mb-4">
              <h3 class="text-base font-bold truncate">${title}</h3>
              <button onclick="state.sheet=null;render();" class="ani-btn-ghost flex size-8 items-center justify-center rounded-full cursor-pointer">${ICONS.x}</button>
            </div>
            ${body}
          </div>
        </div>
      `;
}

// =========================================================================
// Adaptive Shell Renderer (Desktop Sidebar / Tablet Rail / Mobile Tab Bar)
// =========================================================================
function renderPageContent() {
	switch (state.page) {
		case "library":
			return renderLibrary();
		case "detail":
			return renderDetail();
		case "player":
			return renderPlayer();
		case "history":
			return renderHistory();
		case "files":
		case "prepared":
		case "offline":
			return renderFilesHub();
		case "review":
			return renderReviewQueue();
		case "review-inspect":
			return renderReviewInspector();
		case "subscriptions":
			return renderSubscriptions();
		case "settings":
			return renderSettings();
		case "login":
			return renderLogin();
		default:
			return renderLibrary();
	}
}

function navActive(key) {
	if (key === "library")
		return state.page === "library" || state.page === "detail";
	if (key === "files")
		return ["files", "prepared", "offline"].includes(state.page);
	if (key === "review")
		return state.page === "review" || state.page === "review-inspect";
	return state.page === key;
}

function render(opts = {}) {
	const prevSearch = opts.preserveSearchFocus
		? document.getElementById("ani-lib-search")
		: null;
	const selStart = prevSearch ? prevSearch.selectionStart : null;
	const frame = document.getElementById("device-frame");
	const vp = state.viewport;
	const isMobile = vp === "mobile";
	const isTablet = vp === "tablet";
	const isLogin = state.page === "login";
	const isImmersiveMobilePlayer = isMobile && state.page === "player";

	// Update studio control active styles
	document.querySelectorAll(".vp-btn").forEach((btn) => {
		const on = btn.dataset.vp === vp;
		btn.style.background = on ? "var(--studio-primary)" : "transparent";
		btn.style.color = on ? "var(--studio-primary-fg)" : "var(--studio-muted)";
	});
	document.getElementById("toggle-theme").textContent =
		state.theme === "dark" ? "Theme: Dark" : "Theme: Light";
	document.getElementById("toggle-lang").textContent =
		state.lang === "zh" ? "语言: 中文" : "Lang: EN";
	document.getElementById("toggle-notes").textContent = state.showNotes
		? "Design Notes: ON"
		: "Design Notes: Off";
	document.getElementById("toggle-notes").style.borderColor = state.showNotes
		? "var(--studio-primary)"
		: "var(--studio-border)";

	// Frame sizing
	if (isMobile) {
		frame.className =
			"mx-auto w-[390px] h-[810px] rounded-[42px] border-[8px] border-zinc-800 shadow-2xl overflow-hidden relative shrink-0";
	} else if (isTablet) {
		frame.className =
			"mx-auto w-[840px] max-w-full h-[760px] rounded-[28px] border-[6px] border-zinc-800 shadow-2xl overflow-hidden relative";
	} else {
		frame.className =
			"mx-auto w-full max-w-[1440px] h-[780px] rounded-2xl border border-[var(--studio-border)] shadow-xl overflow-hidden relative";
	}

	const navBrowse = [
		{ k: "library", l: t("library"), i: ICONS.library },
		{ k: "history", l: t("history"), i: ICONS.history },
	];
	const navManage = [
		{
			k: "subscriptions",
			l: t("subscriptions"),
			i: ICONS.rss,
			badge: 1,
			tone: "danger",
		},
		{ k: "review", l: t("review"), i: ICONS.review, badge: 2, tone: "warning" },
		{ k: "files", l: t("files"), i: ICONS.files },
	];
	const mobileTabs = [
		{ k: "library", l: t("tabLibrary"), i: ICONS.library },
		{ k: "history", l: t("tabHistory"), i: ICONS.history },
		{
			k: "subscriptions",
			l: t("tabSubs"),
			i: ICONS.rss,
			dot: "var(--ani-danger)",
		},
		{ k: "review", l: t("tabReview"), i: ICONS.review, badge: 2 },
		{ k: "files", l: t("tabFiles"), i: ICONS.files },
	];

	const pageTitleMap = {
		library: t("library"),
		history: t("history"),
		files: t("files"),
		prepared: t("files"),
		offline: t("files"),
		review: t("review"),
		"review-inspect": t("review"),
		subscriptions: t("subscriptions"),
		settings: t("settings"),
		detail: t("library"),
		player: "",
	};

	const toastHtml = state.toast
		? `
        <div class="anim-toast absolute top-3.5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 rounded-full px-4 py-2 text-xs font-semibold shadow-xl border whitespace-nowrap max-w-[92%]"
          style="background:var(--ani-overlay);backdrop-filter:blur(20px);border-color:var(--ani-border-strong);color:var(--ani-text)">
          <span class="size-2 rounded-full shrink-0" style="background:var(--ani-success)"></span>
          <span class="truncate">${state.toast.msg}</span>
        </div>
      `
		: "";

	if (isLogin) {
		frame.innerHTML = `<div class="ani-app w-full h-full overflow-y-auto relative" data-theme="${state.theme}" data-accent="${state.accent}">${toastHtml}${renderLogin()}</div>`;
		return;
	}

	// DESKTOP SHELL (232px Apple Music / Linear Neutral Sidebar + Main Canvas)
	if (vp === "desktop") {
		frame.innerHTML = `
          <div class="ani-app w-full h-full flex relative overflow-hidden" data-theme="${state.theme}" data-accent="${state.accent}">
            ${toastHtml}
            <aside class="w-[232px] shrink-0 h-full flex flex-col border-r p-3 select-none"
              style="background:var(--ani-chrome-solid);border-color:var(--ani-border)">
              <!-- Brand (Clean Monochrome Mark like Apple TV / X / Linear) -->
              <button onclick="navigate('library')" class="flex items-center gap-2.5 px-2.5 py-2 mb-4 rounded-xl text-left cursor-pointer">
                <span class="flex size-8 items-center justify-center rounded-xl shadow-sm" style="background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg)">${ICONS.library}</span>
                <span class="text-base font-bold tracking-tight">Anishelf</span>
              </button>

              <!-- Grouped Nav (Apple Music Pattern: Neutral Active Pill + Accent Icon ONLY) -->
              <nav class="flex-1 space-y-5 overflow-y-auto no-scrollbar">
                <div class="space-y-0.5">
                  <div class="px-2.5 pb-1 text-xs font-semibold tracking-wider" style="color:var(--ani-text-3)">${t("browse")}</div>
                  ${navBrowse
										.map((n) => {
											const act = navActive(n.k);
											return `<button onclick="navigate('${n.k}')" class="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer"
                      style="${act ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-2);font-weight:500;"}">
                      <span style="${act ? "color:var(--ani-accent);" : ""}">${n.i}</span><span>${n.l}</span></button>`;
										})
										.join("")}
                </div>
                <div class="space-y-0.5">
                  <div class="px-2.5 pb-1 text-xs font-semibold tracking-wider" style="color:var(--ani-text-3)">${t("manage")}</div>
                  ${navManage
										.map((n) => {
											const act = navActive(n.k);
											return `<button onclick="navigate('${n.k}')" class="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer"
                      style="${act ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-2);font-weight:500;"}">
                      <span class="flex items-center gap-2.5"><span style="${act ? "color:var(--ani-accent);" : ""}">${n.i}</span><span>${n.l}</span></span>
                      ${n.badge ? `<span class="rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums leading-none" style="background:var(--ani-container-high);color:${n.tone === "danger" ? "var(--ani-danger)" : "var(--ani-text-2)"}">${n.badge}</span>` : ""}
                    </button>`;
										})
										.join("")}
                </div>
              </nav>

              <!-- Docked Activity Pill + Flex Footer (Never Overlaps!) -->
              <div class="pt-3 mt-3 border-t space-y-2" style="border-color:var(--ani-border)">
                <button onclick="state.sheet='prep-queue';render();" class="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors"
                  style="background:var(--ani-container);border:1px solid var(--ani-border);color:var(--ani-text-2)">
                  <span style="color:var(--ani-text-3)">${ICONS.cpu}</span>
                  <span class="truncate flex-1 text-left">${t("prepActivity")}</span>
                </button>
                <button onclick="navigate('settings')" class="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer"
                  style="${navActive("settings") ? "background:var(--ani-nav-active);color:var(--ani-text);font-weight:600;" : "color:var(--ani-text-2);font-weight:500;"}">
                  <span style="${navActive("settings") ? "color:var(--ani-accent);" : ""}">${ICONS.settings}</span><span>${t("settings")}</span>
                </button>
                <div class="flex items-center justify-between gap-1.5 pt-1">
                  <div class="ani-segment flex-1 grid grid-cols-2">
                    <button onclick="state.theme='light';render();" class="ani-segment-btn compact-seg flex justify-center ${state.theme === "light" ? "active" : ""}" title="Light">${ICONS.sun}</button>
                    <button onclick="state.theme='dark';render();" class="ani-segment-btn compact-seg flex justify-center ${state.theme === "dark" ? "active" : ""}" title="Dark">${ICONS.moon}</button>
                  </div>
                  <button onclick="state.lang=state.lang==='zh'?'en':'zh';render();" class="ani-btn-neutral h-8 px-2.5 text-xs font-semibold cursor-pointer">${state.lang === "zh" ? "中" : "EN"}</button>
                </div>
              </div>
            </aside>

            <div class="ani-scroll flex-1 h-full overflow-y-auto px-6 py-6 lg:px-8">
              <div class="mx-auto max-w-6xl">${renderPageContent()}</div>
            </div>
            ${renderSheet()}
          </div>
        `;
	} else if (isTablet) {
		// TABLET SHELL (80px Neutral Navigation Rail)
		const railItems = [
			...navBrowse,
			...navManage,
			{ k: "settings", l: t("settings"), i: ICONS.settings },
		];
		frame.innerHTML = `
          <div class="ani-app w-full h-full flex relative overflow-hidden" data-theme="${state.theme}" data-accent="${state.accent}">
            ${toastHtml}
            <aside class="w-[80px] shrink-0 h-full flex flex-col items-center border-r py-4 px-1.5 select-none"
              style="background:var(--ani-chrome-solid);border-color:var(--ani-border)">
              <button onclick="navigate('library')" class="flex size-10 items-center justify-center rounded-xl mb-5 shadow-sm cursor-pointer" style="background:var(--ani-ink-btn);color:var(--ani-ink-btn-fg)">${ICONS.library}</button>
              <nav class="flex-1 flex flex-col items-center gap-2 w-full">
                ${railItems
									.map((n) => {
										const act = navActive(n.k);
										return `<button onclick="navigate('${n.k}')" class="w-full flex flex-col items-center gap-1 py-1.5 rounded-xl cursor-pointer transition-colors"
                    style="color:${act ? "var(--ani-text)" : "var(--ani-text-2)"}">
                    <span class="relative flex h-8 w-12 items-center justify-center rounded-full" style="${act ? "background:var(--ani-nav-active);color:var(--ani-accent);" : ""}">
                      ${n.i}
                      ${n.badge ? `<span class="absolute -top-0.5 right-1.5 size-2 rounded-full" style="background:var(--ani-${n.tone})"></span>` : ""}
                    </span>
                    <span class="text-[12px] ${act ? "font-semibold" : "font-medium"} truncate max-w-full px-1">${n.l}</span>
                  </button>`;
									})
									.join("")}
              </nav>
              <button onclick="state.theme=state.theme==='dark'?'light':'dark';render();" class="ani-btn-ghost flex size-9 items-center justify-center cursor-pointer">${state.theme === "dark" ? ICONS.sun : ICONS.moon}</button>
            </aside>
            <div class="ani-scroll flex-1 h-full overflow-y-auto p-5">
              ${renderPageContent()}
            </div>
            ${renderSheet()}
          </div>
        `;
	} else {
		// MOBILE SHELL (iPhone 390px: Status Bar + Compact Top Bar + Clean Apple Music Translucent Bottom Tab Bar!)
		const showTopBar =
			!isImmersiveMobilePlayer &&
			state.page !== "detail" &&
			state.page !== "review-inspect";
		frame.innerHTML = `
        <div class="ani-app w-full h-full flex flex-col relative overflow-hidden" data-theme="${state.theme}" data-accent="${state.accent}">
          ${toastHtml}

          <!-- Simulated Mobile Status Bar -->
          <div class="h-9 px-6 flex items-center justify-between text-xs font-semibold shrink-0 select-none ${isImmersiveMobilePlayer ? "bg-[#07080C] text-white" : ""}">
            <span class="tabular-nums">21:41</span>
            <div class="h-4 w-20 rounded-full bg-black/85"></div>
            <span class="tabular-nums">5G · 92%</span>
          </div>

          ${
						showTopBar
							? `
            <!-- Compact Sticky Mobile Top App Bar (52px — Zero Icon-Only Nav Row!) -->
            <header class="ani-glass h-[52px] px-4 flex items-center justify-between border-b shrink-0 z-20" style="border-color:var(--ani-border)">
              <h1 class="text-lg font-bold tracking-tight truncate">${pageTitleMap[state.page] || "Anishelf"}</h1>
              <div class="flex items-center gap-1">
                ${
									state.page === "library"
										? `
                  <button onclick="state.sheet='prep-queue';render();" class="ani-btn-ghost relative flex size-9 items-center justify-center rounded-full cursor-pointer" aria-label="Activity">
                    ${ICONS.cpu}
                    <span class="absolute top-1.5 right-1.5 size-2 rounded-full" style="background:var(--ani-accent)"></span>
                  </button>
                `
										: ""
								}
                <button onclick="navigate('settings')" class="ani-btn-ghost flex size-9 items-center justify-center rounded-full cursor-pointer"
                  style="${navActive("settings") ? "background:var(--ani-nav-active);color:var(--ani-accent);" : ""}" aria-label="${t("settings")}">
                  ${ICONS.settings}
                </button>
              </div>
            </header>
          `
							: ""
					}

          <!-- Scrollable Content Canvas -->
          <div class="ani-scroll flex-1 overflow-y-auto ${isImmersiveMobilePlayer ? "" : "px-4 pt-3.5 pb-24"}">
            ${renderPageContent()}
          </div>

          <!-- Fixed Frosted Bottom Tab Bar (Apple Music / iOS Clean Tinted Icon + Label, No Heavy Pill Blob) -->
          ${
						!isImmersiveMobilePlayer
							? `
            <nav aria-label="Bottom navigation" class="ani-glass absolute inset-x-0 bottom-0 z-30 border-t px-1.5 pt-2 pb-4 grid grid-cols-5" style="border-color:var(--ani-border)">
              ${mobileTabs
								.map((tb) => {
									const act = navActive(tb.k);
									return `
                  <button onclick="navigate('${tb.k}')" class="flex flex-col items-center justify-center gap-0.5 py-0.5 cursor-pointer transition-colors"
                    style="color:${act ? "var(--ani-accent)" : "var(--ani-text-3)"}">
                    <span class="relative flex h-6 w-10 items-center justify-center">
                      ${tb.i}
                      ${tb.badge ? `<span class="absolute -top-1 right-0.5 rounded-full px-1 text-[10px] font-bold leading-tight text-white" style="background:var(--ani-warning)">${tb.badge}</span>` : ""}
                      ${tb.dot ? `<span class="absolute -top-0.5 right-1.5 size-2 rounded-full" style="background:${tb.dot}"></span>` : ""}
                    </span>
                    <span class="text-[12px] leading-tight truncate max-w-full ${act ? "font-semibold" : "font-medium"}">${tb.l}</span>
                  </button>
                `;
								})
								.join("")}
            </nav>
          `
							: ""
					}

          ${renderSheet()}
        </div>
        `;
	}
	// Finish render & restore search input focus when typing
	if (opts.preserveSearchFocus) {
		const nextSearch = document.getElementById("ani-lib-search");
		if (nextSearch) {
			nextSearch.focus();
			if (typeof selStart === "number")
				nextSearch.setSelectionRange(selStart, selStart);
		}
	}
}

// Bind Studio Header Controls
document.querySelectorAll(".vp-btn").forEach((btn) => {
	btn.addEventListener("click", () => {
		state.viewport = btn.dataset.vp;
		state.sheet = null;
		if (state.viewport === "mobile" && state.page === "settings")
			state.mobileSettingsDrilled = false;
		render();
	});
});
document
	.getElementById("quick-page-select")
	.addEventListener("change", (e) => navigate(e.target.value));
document.getElementById("accent-select").addEventListener("change", (e) => {
	state.accent = e.target.value;
	console.debug("[design-review2] Accent changed", { accent: state.accent });
	render();
});
document.getElementById("toggle-theme").addEventListener("click", () => {
	state.theme = state.theme === "dark" ? "light" : "dark";
	console.debug("[design-review2] Theme changed", { theme: state.theme });
	render();
});
document.getElementById("toggle-lang").addEventListener("click", () => {
	state.lang = state.lang === "zh" ? "en" : "zh";
	render();
});
document.getElementById("toggle-notes").addEventListener("click", () => {
	state.showNotes = !state.showNotes;
	render();
});
document
	.getElementById("demo-toast-btn")
	.addEventListener("click", () => showToast(t("toastSample")));

// Initial Render
render();

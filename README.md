# Lagerwerk Plant Machinery Portal

Live portal: https://marketing-in.github.io/lagerwerkfullplant/

Four production plants, every machine in its line:

| # | Plant | Location |
|---|-------|----------|
| 01 | SMT & Test Plant | Bordon, United Kingdom |
| 02 | Electronics & Display Plant | Slovakia |
| 03 | Refrigerator Manufacturing Plant | Jászberény, Hungary |
| 04 | Automotive Press Hardening Plant | Luleå, Sweden |

Each plant has an overview, plant layout, 2D station map, line flow with machine photos, 3D halls, equipment categories, machine list (Excel) and brochure (PDF).

## React source

`src/pages/Lagerwerk.tsx` is the portal as a React page (react-helmet-async, Vite/TypeScript), with its data in `src/pages/lagerwerk/`:

- `lagerwerk-data.json` – plants, halls, lines, stations, machine models, catalogue lots, categories, 2D floor plans
- `lagerwerk-xlsx.ts` – the Excel machine lists (loaded only when someone downloads one)
- `lagerwerk.css` – styles, scoped under `.lwp`

Photos, 3D hall pages, brochure pages and PDFs are served from `ASSET_BASE` (default `/lagerwerk/`).

Machine data and photographs come from the plants' public equipment listings. Line groupings, station assignments, equipment categories and the not-available list are an engineering assessment, not part of the listings. Availability, condition and terms are to be confirmed with each seller.

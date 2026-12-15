# Changelog

All notable changes to this project will be documented in this file.

## [3.8.3] - 2026-12-15
### Changed
- Frontend-Abhängigkeit (`firebase-tools`) innerhalb der Semver-Grenzen aktualisiert (`package-lock.json`).

### Fixed
- **Maschinen-Entscheidungen (`decision.machines` & `result.machineRealLevel`) in Forschungsdaten erhalten** (`functions/src/index.ts`, `functions/src/research.service.ts`, `functions/src/research.test.ts`): `sanitizeResearchDecision()`, `sanitizeResearchHistoryResult()` und `sanitizeResearchRoundSnapshot()` übernehmen nun `machines` (`0..4`) sowie `machineRealLevel` in `research_games` (Spieler-Historie, `rounds`-Subcollection und öffentliche API-/MCP-Exports) statt sie bei der Anonymisierung zu verwerfen.

## [3.8.2] - 2026-12-14
### Fixed
- **Keine Cloud-Migration lokaler Spiele für temporäre PIN-Spieler-Accounts (`player-*`)** (`src/app/game/sync.service.ts`, `src/app/game/sync.service.spec.ts`, `functions/src/index.ts`, `functions/src/sync.test.ts`): Temporäre Multiplayer-PIN-Accounts migrieren nebenbei geöffnete lokale Spiele nun weder beim Login/Reconnect noch bei Spielende in die Cloud-Sammlung `games` (verhindert leere `migrated_player-...`-Geisterspiele im Klassenbetrieb und belässt den lokalen Spielstand im Browser; anonymisierte Forschungsdaten abgeschlossener lokaler Spiele werden weiterhin hochgeladen).

## [3.8.1] - 2026-12-13
### Changed
- **5-Sterne-Bewertung im Spielende-Modal direkt sichtbar (Above the Fold)** (`src/app/game/board/board.html`): Die sofort speichernde 5-Sterne-Leiste sitzt nun direkt unter der eigenen Ergebnis-Karte und oberhalb von Podium und Abschluss-Rangliste, sodass sie ohne Scrollen sofort ins Auge fällt.
- **Kalibrierung der `isLowEngagement`-Schwelle für 6-Runden-Fruchtfolgen** (`functions/src/research.service.ts`, `functions/src/research.test.ts`): Partien mit `2` Parzellenwechseln gelten nur noch dann als geringe Interaktion, wenn zugleich höchstens `2` Gesamt-Entscheidungswechsel, weniger als `40` geänderte Parzellen-Slots oder eine Wechselquote unter `30 %` vorliegen (verhindert Fehlmarkierungen echter 2-Jahres-Fruchtfolgen und wird auch bei bereits persistierten Datensätzen dynamisch neu bewertet).
- Frontend- und Backend-Abhängigkeiten (`@angular/{build,cli,ssr}`, `@capacitor/*`, `@types/node`, `firebase-tools`, `postcss`, `zone.js`) innerhalb der Semver-Grenzen aktualisiert (`package-lock.json`, `functions/package-lock.json`).

## [3.8.0] - 2026-12-08
### Added
- **Qualitätsmarkierung & Filter für Spiele mit geringer Interaktion in Forschungsdaten** (`functions/src/research.service.ts`, `functions/src/index.ts`, `src/app/types.ts`, `src/app/game/game.service.ts`, `src/app/admin/super-admin/*`, `src/app/research/*`): Deterministische Berechnung von `engagement` (`parcelChangeRounds`, `decisionChangeRounds`, `totalChangedSlots`, `changeRate`, `isLowEngagement`) rückwirkend für alle bestehenden Forschungsdatensätze sowie Persistenz bei neuen Uploads; neuer Filter *„Wenig Interaktion ausblenden“* samt Hinweis-Kennzeichnung unter `/admin/super` und `/research`, Query-Parameter `?excludeLowEngagement=true` in `/api/research`, ergänzte CSV-Spalten (`is_low_engagement`, `parcel_change_rounds`, `total_changed_slots`) sowie Filter-Parameter für MCP-Tools.
- **Sofortige, überschreibbare 5-Sterne-Bewertung am Spielende** (`src/app/game/board/board.*`, `src/app/types.ts`, `src/app/game/game.service.ts`, `functions/src/index.ts`, `src/app/admin/super-admin/*`, `src/app/privacy/privacy.html`): Klicks auf 1–5 Sterne im Spielende-Modal speichern die anonyme Bewertung sofort per idempotentem Upsert über ein rein temporäres In-Memory-`ratingToken` (ohne Cookies oder Browser-Speicher); erneutes Klicken überschreibt die vorherige Sternwahl im selben Dokument, optionale Kommentare ergänzen dasselbe Dokument.

### Changed
- **Feedback-Rate-Limit & Benachrichtigungen für Klassenbetrieb optimiert** (`functions/src/index.ts`, `functions/src/feedback.test.ts`, `functions/src/upload.test.ts`): IP-Rate-Limit für `submitFeedback` von `5` auf `60` Anfragen/Minute angehoben (verhindert Blockaden in Schulnetzen hinter gemeinsamer NAT-IP); Super-Admin-E-Mail-Benachrichtigungen werden nun nur noch einmalig bei Kommentaren (`>= 3` Zeichen) oder angegebener Antwort-E-Mail versendet, während reine Sterne-Bewertungen still in `/admin/super` und im Wochen-Digest erscheinen.
- Frontend-Abhängigkeiten (`@angular/*`, `@fontsource-variable/noto-sans`, `firebase-tools`, `globals`) innerhalb der Semver-Grenzen aktualisiert (`package-lock.json`).

## [3.7.0] to [3.7.1] - 2026-11-29
### Added
- **Spielmechanik-Versionsanzeige, Filter & Spezifikations-/Vergleichs-Modal unter `/admin/super`** (`src/app/admin/super-admin/components/super-admin-research.*`, `src/app/admin/super-admin/super-admin.spec.ts`): Im Forschungsdaten-Tab wird nun für jedes abgeschlossene Spiel die Spielmechanik-Version (`v3` / `v2`) angezeigt und lässt sich per Dropdown filtern; ein Klick auf die Version öffnet die rein deklarative Spielmechanik-Beschreibung (inkl. JSON-Export) samt direktem Versionsvergleich zu anderen Mechanik-Versionen.
- **Paginierung für Forschungsdaten & Lehrkräfte unter `/admin/super`** (`src/app/admin/super-admin/super-admin.*`, `src/app/admin/super-admin/components/super-admin-{research,users}.*`): Serverseitige Paginierung (20/Seite) und serverseitige Mechanik-Versions-Filterung für Forschungsdaten (behebt die Diskrepanz zwischen Gesamtzahl `55` im Header und dem bisherigen 50er-Limit in der Tabelle) sowie clientseitige Paginierung (15/Seite) für Lehrkräfte & Administratoren.
- **Zufällige gleichwertige Runde-1-Startvarianten & Telemetrie** (`src/app/game/board/starter-presets.*`, `src/app/game/board/board.*`, `src/app/game/game.service.ts`, `src/app/types.ts`, `src/app/shared/telemetry.service.ts`, `functions/src/telemetry.service.ts`, `src/app/admin/super-admin/components/super-admin-stats.ts`): Optionaler Button *„Beispiel-Start anlegen“* im Willkommens- und „Noch nichts angebaut“-Modal (Runde 0, nicht auf `hard`), der per atomarem Batch-Update zufällig eine von 5 ausgewogenen, ertragsseitig gleichwertigen 40-Parzellen-Startvarianten anlegt (alle Felder bleiben vor Rundenende frei änderbar) und anonym über `quick_game_starter_applied` erfasst wird.

### Changed
- **7-Tage-Löschfrist für lokale Spiel-Telemetrie (`telemetry_local_sessions`)** (`functions/src/telemetry.service.ts`, `functions/src/telemetry.service.test.ts`, `src/app/privacy/privacy.html`, `src/app/admin/super-admin/*`): Anonyme lokale Spielstand-Telemetrie wird nun nach `7` Tagen ohne neue Aktivität automatisch gelöscht (die Spiele selbst bleiben unangetastet); wird ein Spiel später fortgesetzt und sendet neue Telemetriedaten, erscheint es automatisch wieder in der Auswertung.
- **SEO-Header für öffentliche Forschungs-APIs** (`src/server.ts`, `src/server.spec.ts`): Proxied Antworten unter `/api/research`, `/api/mcp` und `/mcp` senden nun `X-Robots-Tag: noindex, follow`, sodass rohe JSON-/CSV-Endpunkte nicht neben der indexierten `/research`-Seite in Suchergebnissen erscheinen.

### Fixed
- **Rundennavigation im Forschungsdaten-Wiedergabemodus freigelegt & stabilisiert** (`src/app/game/board/board.*`): Überlagernde Box *„Nur Lesezugriff (Forschungsdaten)“* und doppelten *„Zurück zu Forschungsdaten“*-Button über dem Spielfeld entfernt (der `← Zurück zu Forschungsdaten`-Button im Header bleibt erhalten), Admin-Vorschau-Hinweis überlappungsfrei in den regulären Layout-Fluss verschoben und das Blättern durch alle Runden bis Runde `0` (`Ausgangslage`) inkl. On-Demand-Laden fehlender Runden-Snapshots und Schutz gegen Zurückspringen abgesichert.

## [3.6.0] - 2026-11-29
### Added
- **Major-Version-Spielmechanik-Registry (`v3`), Persistenz in Forschungsdaten & Programmatischer Versionsvergleich** (`src/app/mechanics-registry.ts`, `functions/src/mechanics-registry.ts`, `src/app/types.ts`, `src/app/game/engine/local-game.service.ts`, `functions/src/index.ts`, `functions/src/research.service.ts`, `src/app/research/*`, `public/llms.txt`, `AGENTS.md`): Neue rein zustandsbeschreibende Mechanik-Spezifikation für Version `3` (`CURRENT_MECHANICS_VERSION = 3`, gekoppelt an die Major-Version in `package.json`), Persistenz von `mechanicsVersion` in lokalen und Cloud-Spielen sowie `research_games` (inkl. deterministischer Altspiel-Zuordnung `v2`/`v3`, neuer CSV-Spalte und `versionBreakdown`), separates `MECHANICS_CHANGELOG` + `compareMechanicsVersions()`, neue REST-Endpunkte (`?resource=mechanics`, `?resource=mechanics-diff&from=&to=`, `?mechanicsVersion=`), neue MCP-Tools (`list_mechanics_versions`, `get_mechanics_spec`, `compare_mechanics_versions`) & Resources (`soil://research/mechanics/*`) sowie Versions-Filter, Spezifikations-Export und Vergleichs-UI unter `/research`.

### Changed
- **Super-Admin-Performance, 24h-Standard & Zeitraumfilter für aktive Spiele** (`src/app/admin/super-admin/*`, `functions/src/index.ts`, `functions/src/telemetry.service.ts`, `src/app/privacy/privacy.html`): Standard-Zeitauswahl unter `/admin/super` auf `24h` gestellt, inaktive Tabs (`users`, `research`, `feedback`) auf Lazy-Loading umgestellt, alle Firestore-Counts in `getSystemStats` parallelisiert (inkl. direkter Server-Zähler für `research`/`feedback`) und `.select()`-Feldprojektion für `games`/`telemetry_local_sessions` ergänzt; unfertige und abgeschlossene Spiele werden nun exakt nach Aktivität im gewählten Zeitraum gefiltert und lokale Spielstände bis zu `400` Tage vorgehalten.
- **Standardrundenzahl auf 6 Runden reduziert & Crossref-geprüfte `v3`-Quellen** (`src/app/landing/landing.ts`, `src/app/admin/dashboard/*`, `sources.json`, `src/app/verify-sources.spec.ts`, `src/app/info/info.*`, `src/app/manual/manual.ts`): Sofort-Spiel, Challenge-Fallback und Spielerstellung im Dashboard starten standardmäßig mit `6` Runden (ohne Balancing-/Formeländerung); alle fehlenden/fehlerhaften Zitate in `sources.json` für den unveränderten `v3`-Stand gegen Crossref bereinigt (u. a. Oerke 2006 / Savary 2019, Yang 2022 / Peng 2025, Wiesmeier 2019 / Poeplau & Don 2015, Bertoni 2020) und `verify-sources.spec.ts` um `CONTRACT_DEFINITIONS` sowie Pflicht-URIs erweitert.
- Frontend-Abhängigkeiten (`autoprefixer`, `postcss`) innerhalb der Semver-Grenzen aktualisiert (`package-lock.json`).

### Fixed
- **Bio-/Chemie-Checkbox-Bug, UI-Klarstellungen & Doppelklick-Schutz** (`src/app/game/round-settings-modal/*`, `src/app/game/board/board.html`, `src/app/game/planting-modal/planting-modal.html`, `src/app/game/round-result-modal/round-result-modal.html`, `src/app/admin/dashboard/*`, `src/app/manual/manual.ts`, `src/app/info/info.ts`): Aktivieren von *Ökologischer Anbau* setzt `Kunstdünger` und `Pflanzenschutzmittel` sofort auf `false` zurück (behebt blockierte `disabled`-Checkboxen ohne Engine-Änderung); Maschinen-Investitionskosten skalieren im Modal korrekt mit `totalRounds` inkl. `timeScale`-Hinweis; veralteter Pestizid-Hinweis entfernt, `Bio-Umst.` zu `Bio-Ertrag` präzisiert, Vertragsstart-Widerspruch (`ab Runde 2`) behoben und Doppel-Erstellung von Cloud-Spielen blockiert.

## [3.5.0] to [3.5.8] - 2026-11-16 to 2026-11-25
### Security
- Cloud Logging in `soil-602ea` auf EU-Datenhaltung (`europe-west4`, 7-Tage-Bucket `eu-operational-logs`) und strikte Datenminimierung gehärtet, reguläre `2xx`/`3xx`-Zugriffsprotokolle ausgeschlossen, Query-Strings (`src/server.ts`) sowie Admin-E-Mails aus Fehlerlogs entfernt und `/privacy` entsprechend präzisiert.
- Express-Edge-Gateway (`src/server.ts`) mit Basis-Security-Headern, `/__/auth/action`-Auslieferung, `405`-Abweisung für fremde Nicht-`GET`/`HEAD`-Requests und Proxy-Timeout (`15s`) gehärtet; `FIREBASE_AUTH` auf bedarfsweises `browserPopupRedirectResolver`-Laden ohne verstecktes OAuth-Iframe auf öffentlichen Seiten umgestellt.

### Added
- **Super-Admin-Telemetrie, 24h-Stundenreihe, Rundenverteilung & Backlink-Prüfung** (`/admin/super`, `functions/src/telemetry.service.ts`, `functions/src/backlinks.service.ts`): 400-Tage-Zeitreihe, stundengenaue `24 Std.`-Ansicht (`telemetry_hourly`), anonymer idempotenter Spielrunden-Status (`telemetry_local_sessions`) mit gestapeltem Säulendiagramm (`R1..Rmax`), kuratiertes Backlink-/OER-Verzeichnis (inkl. `mundo.schule` / MUNDO) samt On-Demand-Linkprüfung sowie erweiterter wöchentlicher Aktivitätsbericht (`weeklyActivityDigest`).
- **Globales Feedback-Modal, 1-Klick-5-Sterne-Bewertung & Feedback-Telemetrie** (`src/app/app.*`, `src/app/admin/components/feedback-modal/*`, `src/app/game/board/*`): Neue Einstiege in Fußzeile und mobilem Spielmenü, direkt sichtbare 5-Sterne-Bewertungsleiste am Spielende, Kategorie-Auswahl sowie anonyme Zähler `feedback_opened` und `feedback_submitted`.
- **7 individuelle Schädlings-Illustrationen** (`public/assets/images/pests/`) sowie anonymer Sofort-Spiel-Funnel (`quick_game_first_plant`, `quick_game_round_1..20`, `quick_game_finished`), positives Berater-Feedback und Sicherheitsabfrage bei komplett unbepflanztem Acker.

### Changed
- **Spielfeld-, Berater-, Rundenergebnis- & Abschluss-UX über alle Gerätekategorien** (`src/app/game/*`): Bodenqualität und Nährstoffe direkt eingeblendet, skalierende Container-Query-Typografie, qualitative Ertragsverlust-Stufen im Berater, kontextuelle Snackbars, neugestaltetes Spielende-Modal mit Hof-Bilanz/Podium sowie optimierte Portrait-/Foldable-Layouts.
- **SEO-/OER-Sichtbarkeit & Service-Worker-Bootstrap** (`src/app/app.routes.ts`, `src/app/info/*`, `src/app/manual/manual.ts`, `src/main.ts`, `public/sitemap.xml`, `public/llms.txt`): Sichtbare `<h1>`-Hierarchie, geschärfte `<title>`/`<meta description>`-Längen, alle 16 Bundesländer-Lehrpläne per `hidden="until-found"` indexierbar, verzögertes Nachladen von `workbox-window` und Semver-Abhängigkeitsupdates.

### Fixed
- **Lokale Spiel-Migration & Telemetrie-Resilienz** (`src/app/game/sync.service.ts`, `src/app/game/engine/local-game.service.ts`, `src/app/shared/telemetry.service.ts`, `functions/src/index.ts`): Aktive `in_progress`-Lokalspiele nicht mehr vorzeitig migriert/gelöscht, `migrateLocalGame` mit `512MiB` und Transaktions-Idempotenz stabilisiert, Client-Telemetrie über `2,5s`-Debounce + Retry gebündelt und Schul-NAT-Rate-Limit auf `300` Anfragen/Minute angehoben.
- **Super-Admin-Cold-Reload, Referrer-Doppelzählungen & Feedback-Modal-Z-Index**: `authStateReady$` gegen vorzeitige Login-Redirects, `0px`-CLS-Skeletons, speicherfreie Referrer-Deduplizierung via `PerformanceNavigationTiming`, elterngesteuertes `isSubmitting` gegen blockierte Buttons sowie `z-[120]` für das Spielfeld-Fehlermodal.

## [3.4.0] to [3.4.21] - 2026-11-01 to 2026-11-12
### Security
- Enforced strict caller authorization on `getGameState(targetUid)` and stripped other players' unsubmitted `pendingDecisions` from non-host responses (`functions/src/index.ts`) to prevent cross-team inspection during active rounds.
- Added sliding-window IP/UID rate limiting (`checkRateLimit` in `functions/src/research.service.ts`) to `playerLogin`, `submitFeedback`, `uploadFinishedGame`, `sendVerificationEmail`, and `sendPasswordResetEmail`, lazy-initialized the Vertex AI `GoogleGenAI` client, chunked Firestore batches past 500 operations in `deleteGames`/`undeleteGames`, and cleaned up orphaned `player-*` Firebase Auth accounts on account deletion.
- Self-hosted the `Noto Sans` variable font locally via `@fontsource-variable/noto-sans`, removed all external Google Fonts and third-party `<link rel="preconnect">` tags (`src/index.html`, `src/sw.js`), and enforced automatic `Do Not Track (DNT)` and `Global Privacy Control (GPC)` opt-out across client telemetry, SSR proxy headers, and `recordTelemetry`.

### Added
- Added native Capacitor 8 apps for iOS/iPadOS (`app.soil`, including versioned `ios/App/App.xcodeproj`, Xcode Cloud `ci_post_clone.sh`, and automated `MARKETING_VERSION`/`CURRENT_PROJECT_VERSION` sync in `scripts/deploy.js`) and Android (`app.soil.twa`, macOS Keychain keystore restoration), complete with native Sign in with Apple (`SignInWithApplePlugin`), Universal Links & Android App Links (`public/.well-known/*`), maskable/high-res PWA icons, multi-device visual/geometrical QA (`npm run test:devices`), and store release documentation (`.agents/skills/soil-release-deploy/`).
- Added a GDPR/TDDDG-compliant, zero-cookie, zero-PII aggregated telemetry system (`functions/src/telemetry.service.ts`, `/api/telemetry`, `src/app/shared/telemetry.service.ts`) counting daily and total pageviews across the 9 public views, key actions (`quick_game_started`, `trailer_opened`, `research_export`), Web vs. PWA usage, and sanitized external referrers in `europe-west4`, surfaced in a redesigned Super-Admin console (`/admin/super`) alongside administrator registration timestamps (`createdAt`).
- Added a dedicated prerendered `/trailer` video watch page with SSR `<video>` markup and self-hosted `VideoObject` structured data, lossless `public/SOIL-screenshot.png` (`1920x1377`), print-ready DIN A4 classroom flyers (`marketing/`), the Nationale Plattform BNE digital quality criteria compliance notice, OER/TULLU licensing (`CC BY 4.0` / `Apache-2.0`) on `/impressum`, `CITATION.cff` & `codemeta.json` repository metadata, and automatic post-deployment IndexNow URL submission.
- Added per-parcel causal attribution (`ParcelRoundFactors`), causal harvest & soil balance transparency cards (`round-result-modal`, `planting-modal`), an in-place crop manual detail overlay, a 4-metric **Analysen & Finanzbericht** trajectory chart (`Finanzen`, `Nachhaltigkeit`, `Bodenqualität Ø`, `Nährstoffe Ø`), host `forceAdvanceRound` controls, masked classroom PIN toggles, 1-click lesson duration presets (`5` / `8` / `10` rounds), and compact portrait `BoardHudComponent` SVG controls.

### Changed
- Rebalanced short- and medium-horizon classroom sessions (`5–50` rounds) across both `GameEngine` implementations: horizon-scaled starting soil quality (`getStartingSoilForRoundLimit`), horizon-adaptive weather grace period (`getGraceRoundsForLimit`) and regional contract start round, intensive root-crop tillage soil loss (`-5.5 %` potato, `-4.5 %` sugar beet) with progressive multi-year exhaustion, and `BIO_MARKET_MULTIPLIER: 1.45`.
- Migrated the Service Worker to Workbox (`src/sw.js`, `scripts/build-sw.js`), implemented tiered `Cache-Control` headers in `src/server.ts`, removed OS auto-fullscreen jumps on `/trailer`, aligned educator SEO metadata around `Planspiel BNE` and `Brachland (Grünbrache / Blühstreifen)`, externalized >50-line component templates, replaced all native `alert()`/`prompt()` dialogs with custom modals, and added semantic HTML5 landmarks, keyboard-accessible parcels, safe-area insets, and portrait global footer visibility across all routes.

### Fixed
- Resolved Google Search Console and Bing Webmaster Tools indexing and SEO diagnostics (`src/server.ts`, `src/app/app.routes.ts`, `src/app/seo-consistency.spec.ts`): direct HTTP `404` responses without redirect hops for `/en/*` and unknown paths, single-hop `301` canonical redirects, `X-Robots-Tag: noindex, nofollow` on utility/CSR/404 routes, self-hosted `contentUrl` video metadata (`https://soil.app/assets/video/soil-trailer.mp4` without external YouTube `embedUrl`), semantic `<h1>` headings on `/admin`, `/game-login`, and `/admin/super`, descriptive German `alt` attributes, and SSR host-header handling for CSR routes.
- Fixed Apple OAuth (`apple.com` / `privaterelay.appleid.com`) educator onboarding and native Capacitor Firebase Auth API key routing (`src/app/app.config.ts`), `getAllAdmins` timestamp serialization, per-game `Hof-Auszeichnungen` scoping (`syncCollectedStickers()`), mobile touch tap responsiveness inside `Anbau-Auswahl` and board overlays, and immediate PWA Service Worker cache invalidation.

## [3.3.0] to [3.3.14] - 2026-10-29 to 2026-10-31
### Added
- Added a landing page trailer modal (`data-testid="landing-watch-trailer"`, `data-testid="trailer-modal"` in `src/app/landing/landing.ts`) with a direct faststart MP4 binary (`public/assets/video/soil-trailer.mp4`), German subtitle tracks (`.srt`/`.vtt`), fullscreen autoplay, `VideoObject` structured data in `src/app/app.routes.ts`, and `<video:video>` + `<lastmod>` sitemap metadata in `public/sitemap.xml` and `scripts/deploy.js`.
- Added a comprehensive German school curriculum mapping section (`#curriculum`, covering spiral progression across grades 5–13, difficulty presets, a Bundesland selector, and mandatory curriculum anchors for BNE, Biologie, Geographie / Erdkunde, and Wirtschaft across all 16 Bundesländer) and a collapsible educator FAQ section (`#faq`) with `FAQPage` + `AboutPage` Schema.org JSON-LD to `/info` (`src/app/info/info.html`, `src/app/info/info.ts`, `src/app/app.routes.ts`).
- Added Lighthouse Agentic Browsing discovery support with `/llms.txt` (`public/llms.txt`), Agent Resource Discovery manifests (`public/.well-known/ard.json` and `public/.well-known/ai-catalog.json`), `<link rel="ard" href="/.well-known/ard.json" />` in `src/index.html`, and explicit Express handlers plus a `404` catch-all for unknown `/.well-known/*` probes in `src/server.ts`.

### Changed
- Redesigned `Finanzbericht` (`src/app/game/finance/finance.ts`, `src/app/game/finance/finance.html`) with `100.000 €` initial capital in the chart history, dynamic Y-axis scaling (`getMinCapital()` / `getMaxCapital()`), distinct team colors, a header round switcher (`R1`…`RN`), always-visible strategy badges (`Entscheidungen`), active-crop filtering (`getActiveSeedCrops()` / `getActiveHarvestCrops()`), and full breakdown rows for mineral fertilizer, overdraft interest, and regional contract bonuses.
- Unified the nutrition terminology from `Mineralstoffe` to `Nährstoffe` across the HUD, board modals, advisor service, manual crop cards, game constants, and landing page trailer video.
- Compacted `Hof-Auszeichnungen` in the sticker album modal (`src/app/game/board/board.html`) and round result modal (`src/app/game/round-result-modal/round-result-modal.html`) into horizontal thumbnail badges, promoted weather and pest conditions to a top-of-modal status strip (`data-testid="round-conditions-strip"`), and updated the harvest overlay (`src/app/game/parcel/`) to display `Weidehaltung` and `Grünbrache` with neutral green tinting instead of `0 dt (0%)`.
- Aligned the layout width (`max-w-6xl`), header, and section card styling of `/impressum` (`src/app/impressum/impressum.ts`) and `/privacy` (`src/app/privacy/privacy.ts`) with `/manual`, `/info`, and `/research`, and standardized German typography across `/info`, `/manual`, and `/privacy`.

### Fixed
- Excluded `/assets/video/**` from `src/ngsw-config.json` so HTTP `206 Range` video streaming works reliably on Firebase App Hosting, updated `/sitemap.xml` and prerendered `<route>/index.html` serving in `src/server.ts`, allowed crawlers in `public/robots.txt` to read `noindex, nofollow` meta tags on auth and legal routes, and resolved Google Search Console Rich Result metadata warnings on `/` and `/research`.
- Fixed HUD header button overlap at narrow desktop widths (`src/app/game/board/components/board-hud.html`) and immediate change detection when switching `?gameId=...` on a mounted `Board` (`src/app/game/board/board.ts`).

## [3.2.0] to [3.2.3] - 2026-10-29
### Added
- Implemented declarative route-driven SEO (`RouteSeoData` in `src/app/app.routes.ts` and `App` in `src/app/app.ts`) with per-route `<title>`, `<meta name="description">`, `<meta name="robots">`, Open Graph / Twitter Card tags, canonical `<link rel="canonical">`, and Schema.org JSON-LD (`SoftwareApplication`, `LearningResource`, `TechArticle`, `AboutPage`, and `Dataset`).
- Added a 1-click **Sofort spielen** button (`data-testid="landing-quick-play"`) on the landing page (`src/app/landing/landing.ts`) that immediately creates and launches a default 10-round local single-player game against 3 AI farms.
- Added deterministic weather and pest seed support (`GameEngine.seededRandom`, `GameEngine.rollWeather`, `GameEngine.rollRoundEvents` in `src/app/game/engine/game-engine.ts` and `functions/src/game-engine.ts`, and `LocalGameService` in `src/app/game/engine/local-game.service.ts`) so local games and friend challenges replay identical weather and pest trajectories.
- Added a shareable end-of-game scorecard and friend challenge link (`data-testid="share-scorecard-btn"` and `data-testid="challenge-result-banner"` in `src/app/game/board/board.html` and `src/app/game/board/board.ts`) plus challenge banner & launch support on the landing page (`data-testid="challenge-banner"` in `src/app/landing/landing.ts`).
- Added a reusable history-aware `BackButtonComponent` (`src/app/shared/back-button/back-button.ts`) with a segmented `SOIL` home logo link (`routerLink="/"`), header **Drucken** actions on `/manual` and `/info`, and an in-game feedback button (`data-testid="hud-feedback-button"`) in `BoardHudComponent`.
- Added opt-in / optional contact email capture to `FeedbackModal` (`src/app/admin/components/feedback-modal/feedback-modal.ts`), the game-end feedback form (`src/app/game/board/board.html`, `src/app/game/board/board.ts`), and `submitFeedback` (`functions/src/index.ts`) so logged-in educators can include their email address via toggle and guests can optionally provide an email address for follow-up replies.
- Added the scheduled Cloud Function `weeklyActivityDigest` (`every monday 08:00` `Europe/Berlin`) and `sendWeeklyActivityDigest()` helper in `functions/src/index.ts` to email a 7-day summary of completed research games, active cloud games, pending educator accounts, and recent feedback to super-administrators.
- Added 301 redirects in `src/server.ts` from legacy localized URLs (`/de/*`, `/en/*`, `/en-US/*`) to canonical root paths.
### Changed
- Enabled build-time static prerendering (`"prerender": true` in `angular.json` and `RenderMode.Prerender` in `src/app/app.routes.server.ts`) for `/`, `/manual`, `/info`, `/research`, `/admin`, `/impressum`, and `/privacy`, and removed `@defer (hydrate on viewport)` around `#info-section` on the landing page so full semantic HTML and internal links are immediately crawlable.
- Removed the fixed top `<nav>` bar from all non-HUD views (`/`, `/manual`, `/info`, `/research`, `/impressum`, `/privacy`, `/admin/login`, `/admin/register`, `/game-login`, `/delete-account`) in favor of `BackButtonComponent` inside page headers, and cleaned up legacy `*ngIf`, empty `@defer`, and redundant `<ng-container>` blocks.
- Made feedback text comments optional in `FeedbackModal`, the game-end feedback form (`src/app/game/board/board.html`), and the `submitFeedback` Cloud Function (`functions/src/index.ts`) so players can submit 1-click star ratings at any point during or after a game, and updated feedback buttons to use the Material Design feedback icon.
- Refined the landing page `Über das Spiel` and `Nachhaltigkeit` cards (`src/app/landing/landing.ts`) with BNE/subject keywords (`Biologie`, `Geographie`, `Wirtschaft`, `Sekundarstufe I & II`, `Wissens-Handlungs-Lücke`), clear instant single-player vs. verified teacher account explanations, a direct link to `/research`, and updated `/privacy` (`src/app/privacy/privacy.ts`) to document optional contact email submission for feedback replies.
- Aligned `public/sitemap.xml`, `public/robots.txt`, and `src/server.ts` so `sitemap.xml` lists only indexable public pages (`/`, `/manual`, `/info`, `/research`, `/admin`) while allowing `/impressum` in `robots.txt` so crawlers can process its `<meta name="robots" content="noindex, nofollow">` directive.
### Fixed
- Fixed a sticky `<meta name="robots" content="noindex">` bug when navigating from `/impressum` or `/privacy` back to indexable pages by managing `robots` declaratively on every route navigation.

## [3.1.0] to [3.1.1] - 2026-10-28 to 2026-10-29
### Added
- Added the public **Offene Forschungsdaten** view (`/research`), a rate-limited read-only REST/CSV endpoint (`researchApi`), and a stateless JSON-RPC 2.0 Model Context Protocol server (`researchMcp`) exposing strictly anonymized `research_games` trajectories, summary metrics, crop/input distributions, and empirical strategy clusters (#19), served directly under `https://soil.app/api/research` and `https://soil.app/api/mcp` via SSR Express reverse-proxy routes (`src/server.ts`) and Firebase Hosting rewrites (`firebase.json`).
- Enabled unauthenticated read-only board replay on `/game?gameId=research_...&playerUid=...&viewOnly=true` so educators and researchers can inspect anonymized round-by-round field states without logging in.
- Implemented ecological pest outbreak intensity scaling (`GAME_CONSTANTS.PEST_INTENSITY`) in `GameEngine.calculateYield` and `sources.json` (grounded in Dainese et al., 2019 *Science Advances* & ISIP), dampening pest yield losses in diverse crop rotations (`≤ 20 %` crop share) relative to monocultures (`≥ 50 %` crop share) (#21).
### Changed
- Consolidated agent rules into `AGENTS.md` and on-demand workspace skills in `.agents/skills/` (`soil-release-deploy`, `soil-local-dev-qa`).
- Refactored `GameEngine`, `AiAgent`, Cloud Functions (`functions/src/index.ts`, `functions/src/research.service.ts`), and frontend services/components to reduce cognitive complexity across all 181 files below 15 (`maxAllowedComplexity: 15` in `biome.json`) and enabled Biome's HTML linter (`html.linter.enabled: true`) across all Angular templates (#16, #17).
- Configured `lychee.toml` to accept HTTP `403` status codes (`accept = ["100..=103", "200..=299", "403"]`) and `exclude_all_private = true`, and updated `firebase-tools` (`15.34.2`).

## [3.0.0] to [3.0.1] - 2026-10-27
### Added
- Added Audience & Difficulty presets (`Einsteiger / Unterstufe`, `Standard / Mittelstufe`, `Profi / Oberstufe`) to the game creation UI and backend/local game initialization, configuring 5-zone starting field distributions, weather forecast precision, overdraft interest (`0 %` / `6 %` / `10 %`), and insolvency limits.
- Implemented a 2-round weather grace period at game start, full-sentence seasonal weather forecasts (`Prognose`), late-game climate escalation on `hard` difficulty, and the `Hitzewelle` (`HeatWave`) weather event.
- Added scientifically and policy-grounded 3-round Regional Contracts (`Leguminosen-Initiative`, `Humus-Pakt`, `Brotgetreide-Vertrag`, `Öko-Pionier`) starting in Round 3, modeled after German GAP 2024/2025 Eco-Schemes (`ÖR 1a`, `ÖR 2`, `ÖR 6`) and peer-reviewed agronomy literature (`sources.json`).
- Introduced the unified **Zukunftsfähiger Hof** (Sustainability & Viability) primary score combining financial health and living soil (`avgSoil`), accompanied by an animated round leaderboard (also accessible live in the `Team & Hof-Auszeichnungen` modal), 8 collectible **Hof-Sticker** milestones, and custom square artwork across weather, pests, contracts, and stickers.
- Added an accessible pre-decision crop rotation (`Fruchtfolge`), soil impact, and requirement preview inside the planting modal (shown when selected parcels share a uniform previous crop), as well as `Fruchtfolge ▼` warnings and `dt` harvest units on board parcels.
### Changed
- Replaced glassmorphism (`backdrop-blur`, `backdrop-filter`, `rounded-3xl`, and dynamic `PerformanceService` tiering) across the entire application with a crisp, high-contrast, opaque surface hierarchy (`bg-gray-900` / `bg-gray-950`) and a semi-transparent blur-free global footer (`bg-gray-950/85`).
- Redesigned `/manual` (`Handbuch`) and `/info` (`Hintergrund`) with a responsive 2-column Table of Contents layout, external crop rotation flow arrows (`→ [ Kultur ] →`), combined **Zentrale Forschungsarbeit & Publikationen** (`#research` & `#publications`) at the top of `/info` with direct links to Dr. Nina Wolf's 2014 dissertation and public references, and global German auto-hyphenation (`hyphens: auto`, `text-wrap: pretty`).
- Standardized all user-facing copy across the game, manual, legal pages, and authentication flows to use informal `"du"` or neutral phrasing instead of formal `"Sie"`.
- Conditionally hid inactive Pest and Challenge side cards on the game board so only active round events and the Weather + Prognose card are displayed.
- Updated and expanded frontend unit tests (`Vitest`), backend & balancing tests (`functions`), and all 12 Cypress E2E test suites (`cypress/e2e/`).
- Updated frontend dependencies within semver constraints (`@angular/cli`, `@angular/build`, `@angular/ssr`, `@analogjs/*`, `firebase-tools`, `postcss`, `autoprefixer`).
### Fixed
- Fixed text clipping on compound weather labels such as `Starkregen/Hochwasser` in the game board weather card and HUD popover by allowing line breaks after slashes (`/\u200B`) with `break-words`.

## [2.6.0] to [2.6.31] - 2026-02-22 to 2026-10-20
### Security
- Locked down `firestore.rules` and `storage.rules` (`allow read, write: if false`) so all data access goes through authenticated Cloud Functions.
- Enforced strict role and caller authorization across `setAdminRole`, `calculateNextRound`, `triggerAiTurn`, and `saveDraft`, added HTML escaping and origin validation across email/feedback functions, and replaced `Math.random()` with `crypto.randomInt()` for PIN generation.
### Added
- Implemented the agricultural advisor (`GameAdvisorComponent`), interactive Shepherd.js guided tour (`TourService`), GDPR-compliant privacy policy (`/privacy`), account and local data deletion (`/delete-account`), 404 Not Found page, Android TWA `assetlinks.json` verification route, and comprehensive unit/E2E test suites with coverage thresholds.
### Changed
- Migrated from `@angular/fire` to the native Firebase SDK and unified Cloud Functions tests under Vitest.
- Standardized navigation headers, SEO metadata, and `SOIL` branding across all views.
### Fixed
- Made `uploadGameForResearch` idempotent (`research_<gameId>`), prevented test games/accounts from polluting research analytics, archived active multiplayer games prior to deletion, and excluded static SEO/TWA files from Service Worker navigation fallbacks.

## [2.5.0] to [2.5.15] - 2026-02-05 to 2026-02-16
### Added
- Feat: integrate feedback form directly into game end modal.
- Feat: improve research data view with game expansion and player details.
- Feat: add quick start, update game defaults, and refine terminology to 'Lernende'.
- Feat: implement super-admin game review, local game sync, and AI strategy clustering.
- Test: implement comprehensive game playthrough scenarios and unit tests for sync logic.
### Fixed
- Fix: resolve unauthenticated errors in local game upload and improve sanitization.
- Fix: align crop constants with real-world data and implement range-based verification.
- Fix: rebalance economy, increase pest impact, and improve AI strategy.

## [2.1.0] to [2.4.1] - 2026-01-24 to 2026-01-30
### Added
- Feat: implement high EU subventions for fallow fields (Grünstreifen).
- Feat: add direct earnings for livestock and increase costs.
- Feat: optimize PWA manifest and service worker for store submission.
### Changed
- Refactor: remove multi-language support and simplify to single German package.
- Refactor: centralize constants, balance weather impact, and align game engines.
- UI: refine select dropdown styling and improve accessibility.

## [2.0.0] to [2.0.8] - 2026-01-23
### Added
- Feat: implement Hybrid Architecture (Local & Cloud Games).
- Feat: port game engine and AI agent to frontend for offline-capable local games.
- Feat: replace Angular Service Worker with Workbox for better PWA control.
- Feat: implement background sync for local games and guest user migration.
- Feat: implement Web Share and Badging APIs.
- Feat: enable SSR (Server-Side Rendering) with client hydration and prerendering.
### Changed
- Refactor: architectural cleanup and code refactoring for PWA standards.

## [1.1.0] to [1.11.14] - 2026-01-03 to 2026-01-16
### Added
- Feat: migrate to Firebase App Hosting and purge legacy data structures.
- Feat: implement Internationalization (I18n) using Transloco.
- Feat: implement game end celebration and finance summaries.
- Feat: add round timers and dashboard enhancements.
- Chore: implement dynamic versioning from git tags and build IDs.
### Fixed
- Fix: resolve critical I18n runtime errors and Service Worker caching issues.

## [0.2.2] to [0.2.7] - 2025-12-15
### Initial Development
- Initial project setup and prototype of the game engine.
- Setup Firebase project structure (Auth, Firestore, Functions).

